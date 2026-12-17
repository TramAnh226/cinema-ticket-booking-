import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { env } from '../config/env.js';

export function buildHelmetMiddleware() {
  return helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'https:'],
      },
    },
    hsts: env.NODE_ENV === 'production',
  });
}

export function buildCorsMiddleware() {
  return cors({
    origin(origin, callback) {
      // Cho phép requests không có Origin (ví dụ curl, supertest, server-to-server)
      if (!origin) return callback(null, true);
      if (env.allowedOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(new Error('Origin not allowed by CORS'));
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'x-request-id', 'Idempotency-Key', 'X-Guest-Token'],
    exposedHeaders: ['Location', 'Retry-After', 'x-request-id'],
  });
}

export function createGlobalRateLimiter({
  max = env.GLOBAL_RATE_LIMIT_MAX,
  windowMs = env.GLOBAL_RATE_LIMIT_WINDOW_MS,
} = {}) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      error: {
        code: 'TOO_MANY_REQUESTS',
        message: 'Quá nhiều yêu cầu, vui lòng thử lại sau',
      },
    },
  });
}

export const globalRateLimiter = createGlobalRateLimiter();


export function createSensitiveAuthRateLimiter({ max } = {}) {
  const resolvedMax = max ?? (env.NODE_ENV === 'test' ? 1000 : 10);
  return rateLimit({
    windowMs: 60 * 1000,
    max: resolvedMax,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    message: {
      error: { code: 'RATE_LIMITED', message: 'Thao tác quá nhanh, vui lòng chờ 1 phút' },
    },
  });
}

export const sensitiveAuthRateLimiter = createSensitiveAuthRateLimiter();

/**
 * Bảo vệ CSRF cho các endpoint dựa trên cookie (/auth/refresh, /auth/logout):
 * từ chối nếu có Origin/Referer không nằm trong danh sách cho phép.
 */
export function verifyCookieOrigin(req, res, next) {
  const origin = req.headers.origin;
  if (origin && !env.allowedOrigins.includes(origin)) {
    return res.status(403).json({
      error: { code: 'FORBIDDEN_ORIGIN', message: 'Origin không hợp lệ' },
    });
  }
  const referer = req.headers.referer;
  if (!origin && referer) {
    try {
      const refOrigin = new URL(referer).origin;
      if (!env.allowedOrigins.includes(refOrigin)) {
        return res.status(403).json({
          error: { code: 'FORBIDDEN_ORIGIN', message: 'Referer origin không hợp lệ' },
        });
      }
    } catch {
      return res.status(403).json({
        error: { code: 'FORBIDDEN_ORIGIN', message: 'Referer không hợp lệ' },
      });
    }
  }
  return next();
}

export function noStorePersonalData(req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  return next();
}
