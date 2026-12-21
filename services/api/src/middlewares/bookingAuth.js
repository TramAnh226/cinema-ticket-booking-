import { jwtVerify } from 'jose';
import { ROLES } from '@cinema/shared';
import { env } from '../config/env.js';
import { resolveAuthenticatedUser } from './auth.js';
import { AppError } from './errorHandler.js';

const secretKey = new TextEncoder().encode(env.JWT_ACCESS_SECRET);

async function defaultVerifyJwt(token) {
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
}

/**
 * Middleware cho phép Customer JWT (ưu tiên) hoặc Guest không cần token
 * (dùng cho lookup / payment-sessions / cancel bằng contact).
 */
export function createOptionalCustomerActor({ verifyJwt = defaultVerifyJwt, authModel = null } = {}) {
  return async function optionalCustomerActor(req, _res, next) {
    const authHeader = req.headers.authorization;
    if (authHeader === undefined) {
      req.actor = { type: 'guest', role: ROLES.GUEST };
      return next();
    }

    if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Thiếu access token hợp lệ'));
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Token rỗng'));
    }

    let jwtUser;
    try {
      jwtUser = await verifyJwt(token);
    } catch {
      return next(new AppError(401, 'INVALID_TOKEN', 'Access token không hợp lệ hoặc đã hết hạn'));
    }

    let user;
    try {
      user = await resolveAuthenticatedUser(jwtUser, authModel);
    } catch (err) {
      return next(err);
    }

    if (user.role !== ROLES.CUSTOMER) {
      return next(new AppError(403, 'FORBIDDEN', 'Chỉ khách hàng hoặc khách vãng lai được thực hiện'));
    }

    req.user = user;
    req.owner = {
      type: 'customer',
      userId: user.id,
    };
    req.actor = {
      type: 'customer',
      userId: user.id,
      role: user.role,
      ownerKey: `customer:${user.id}`,
    };
    return next();
  };
}
