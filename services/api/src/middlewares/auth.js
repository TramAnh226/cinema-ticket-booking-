import { jwtVerify } from 'jose';
import { ROLES } from '@cinema/shared';
import { env } from '../config/env.js';
import { AppError } from './errorHandler.js';

const secretKey = new TextEncoder().encode(env.JWT_ACCESS_SECRET);

/**
 * Xác thực JWT Access Token (HS256 only, kiểm tra iss, aud, exp).
 */
export async function authenticate(req, _res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Thiếu access token hợp lệ'));
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(new AppError(401, 'UNAUTHORIZED', 'Token rỗng'));
  }

  try {
    const { payload } = await jwtVerify(token, secretKey, {
      algorithms: ['HS256'],
      issuer: env.JWT_ISSUER,
      audience: env.JWT_AUDIENCE,
    });

    req.user = {
      id: payload.sub,
      role: payload.role,
      cinemaIds: Array.isArray(payload.cinemaIds) ? payload.cinemaIds : [],
    };
    return next();
  } catch {
    return next(new AppError(401, 'INVALID_TOKEN', 'Access token không hợp lệ hoặc đã hết hạn'));
  }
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
