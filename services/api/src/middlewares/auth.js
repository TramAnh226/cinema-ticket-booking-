import { jwtVerify } from 'jose';
import { ROLES } from '@cinema/shared';
import { env } from '../config/env.js';
import { createKnexGuestSessionModel } from '../models/guestSession.model.js';
import { hashToken } from '../services/token.service.js';
import { AppError } from './errorHandler.js';

const secretKey = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
const defaultGuestSessionModel = createKnexGuestSessionModel();

export async function resolveAuthenticatedUser(jwtUser, authModel) {
  if (!authModel || typeof authModel.findUserById !== 'function') {
    return jwtUser;
  }

  const dbUser = await authModel.findUserById(jwtUser.id);
  if (!dbUser || !dbUser.is_active) {
    throw new AppError(401, 'UNAUTHORIZED', 'Tài khoản không tồn tại hoặc đã bị khóa');
  }

  const dbTokenVersion = Number(dbUser.token_version ?? 0);
  const jwtTokenVersion = typeof jwtUser.tokenVersion === 'number' ? jwtUser.tokenVersion : 0;
  if (jwtTokenVersion !== dbTokenVersion) {
    throw new AppError(401, 'UNAUTHORIZED', 'Phiên đăng nhập đã bị thu hồi');
  }

  const needsCinemas = dbUser.role === ROLES.STAFF || dbUser.role === ROLES.MANAGER;
  const cinemaIds =
    needsCinemas && typeof authModel.getUserCinemaIds === 'function'
      ? await authModel.getUserCinemaIds(dbUser.id)
      : [];

  return {
    id: dbUser.id,
    role: dbUser.role,
    cinemaIds: Array.isArray(cinemaIds) ? cinemaIds : [],
  };
}

async function verifyBearerToken(authHeader) {
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    throw new AppError(401, 'UNAUTHORIZED', 'Thiếu access token hợp lệ');
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    throw new AppError(401, 'UNAUTHORIZED', 'Token rỗng');
  }

  try {
    const { payload } = await jwtVerify(token, secretKey, {
      algorithms: ['HS256'],
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
    });

    return {
      id: payload.sub,
      role: payload.role,
      cinemaIds: Array.isArray(payload.cinemaIds) ? payload.cinemaIds : [],
      tokenVersion: typeof payload.tokenVersion === 'number' ? payload.tokenVersion : 0,
    };
  } catch {
    throw new AppError(401, 'INVALID_TOKEN', 'Access token không hợp lệ hoặc đã hết hạn');
  }
}

async function verifyGuestTokenHeader(rawGuestToken, guestSessionModel) {
  const token = typeof rawGuestToken === 'string' ? rawGuestToken.trim() : '';
  if (!token) {
    throw new AppError(401, 'UNAUTHORIZED', 'Thiếu thông tin xác thực');
  }

  const tokenHash = hashToken(token);
  const session = await guestSessionModel.findGuestSessionByHash(tokenHash);
  if (!session) {
    throw new AppError(401, 'GUEST_TOKEN_INVALID', 'Guest token không hợp lệ');
  }

  const expiresAtMs = new Date(session.expires_at).getTime();
  if (!Number.isFinite(expiresAtMs) || expiresAtMs <= Date.now()) {
    throw new AppError(401, 'GUEST_TOKEN_EXPIRED', 'Guest token đã hết hạn');
  }

  return {
    id: session.id,
    tokenHash,
    expiresAt: new Date(expiresAtMs).toISOString(),
  };
}

/**
 * Tạo middleware xác thực JWT Access Token (HS256 only, kiểm tra iss, aud, exp)
 * và đối chiếu trạng thái is_active / role / cinemaIds mới nhất khi có authModel.
 */
export function createAuthenticate({ authModel = null } = {}) {
  return async function authenticateMiddleware(req, _res, next) {
    try {
      const jwtUser = await verifyBearerToken(req.headers.authorization);
      req.user = await resolveAuthenticatedUser(jwtUser, authModel);
      return next();
    } catch (err) {
      return next(err);
    }
  };
}

export const authenticate = createAuthenticate();

/**
 * Tạo bộ middleware xác thực chủ sở hữu (Customer JWT hoặc Guest token).
 */
export function createOwnerAuthMiddlewares({
  guestSessionModel = defaultGuestSessionModel,
  authModel = null,
} = {}) {
  async function authenticateOrGuest(req, _res, next) {
    try {
      const authHeader = req.headers.authorization;
      if (authHeader !== undefined) {
        const jwtUser = await verifyBearerToken(authHeader);
        const user = await resolveAuthenticatedUser(jwtUser, authModel);
        if (user.role !== ROLES.CUSTOMER) {
          return next(
            new AppError(403, 'FORBIDDEN', 'Chỉ khách hàng hoặc khách vãng lai mới được thao tác'),
          );
        }
        req.user = user;
        req.owner = { type: 'customer', userId: user.id };
        return next();
      }

      const rawGuestToken = req.headers['x-guest-token'];
      const guest = await verifyGuestTokenHeader(rawGuestToken, guestSessionModel);
      req.guest = guest;
      req.owner = { type: 'guest', tokenHash: guest.tokenHash, expiresAt: guest.expiresAt };
      return next();
    } catch (err) {
      return next(err);
    }
  }

  async function requireJwtAndGuestToken(req, _res, next) {
    try {
      const jwtUser = await verifyBearerToken(req.headers.authorization);
      const user = await resolveAuthenticatedUser(jwtUser, authModel);
      if (user.role !== ROLES.CUSTOMER) {
        return next(
          new AppError(403, 'FORBIDDEN', 'Chỉ tài khoản khách hàng mới được nhận chuyển giữ ghế'),
        );
      }
      const guest = await verifyGuestTokenHeader(req.headers['x-guest-token'], guestSessionModel);

      req.user = user;
      req.guest = guest;
      req.owner = { type: 'customer', userId: user.id };
      return next();
    } catch (err) {
      return next(err);
    }
  }

  return { authenticateOrGuest, requireJwtAndGuestToken };
}

const defaultOwnerMiddlewares = createOwnerAuthMiddlewares();
export const authenticateOrGuest = defaultOwnerMiddlewares.authenticateOrGuest;
export const requireJwtAndGuestToken = defaultOwnerMiddlewares.requireJwtAndGuestToken;

/**
 * Yêu cầu Guest token còn tối thiểu `minMinutes` phút trước khi tạo hold mới.
 */
export function guestTokenMinRemaining(minMinutes = env.GUEST_TOKEN_MIN_REMAINING_SECONDS / 60) {
  const minMs = minMinutes * 60 * 1000;
  return (req, _res, next) => {
    if (req.owner?.type !== 'guest') {
      return next();
    }

    const expiresAtMs = new Date(req.owner.expiresAt).getTime();
    if (!Number.isFinite(expiresAtMs) || expiresAtMs - Date.now() < minMs) {
      return next(
        new AppError(
          401,
          'GUEST_TOKEN_EXPIRED',
          'Phiên khách không đủ thời gian còn lại, vui lòng tạo phiên mới',
        ),
      );
    }
    return next();
  };
}

/**
 * Kiểm tra vai trò người dùng phía server.
 */
export function authorize(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Chưa xác thực'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(new AppError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này'));
    }
    return next();
  };
}

/**
 * Giới hạn phạm vi cụm rạp cho staff/manager.
 * Trả 404 cho tài nguyên thuộc cụm rạp khác để tránh lộ sự tồn tại (IDOR).
 */
export function scopeToCinema(getCinemaIdFromReq) {
  return async (req, _res, next) => {
    if (!req.user) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Chưa xác thực'));
    }
    if (req.user.role === ROLES.ADMIN) {
      return next();
    }

    try {
      const targetCinemaId = await Promise.resolve(getCinemaIdFromReq(req));
      if (!targetCinemaId || !req.user.cinemaIds.includes(targetCinemaId)) {
        return next(new AppError(404, 'NOT_FOUND', 'Không tìm thấy tài nguyên'));
      }
      return next();
    } catch (err) {
      return next(err);
    }
  };
}
