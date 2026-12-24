import cors from 'cors';
import helmet from 'helmet';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import { env } from '../config/env.js';
import { AppError } from './errorHandler.js';

export function buildHelmetMiddleware() {
  const imgSources = [
    "'self'",
    'data:',
    'https:',
    ...env.allowedOrigins,
  ].filter((source, index, sources) => sources.indexOf(source) === index);

  return helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", "'unsafe-inline'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: imgSources,
        ...(env.NODE_ENV !== 'production'
          ? { upgradeInsecureRequests: null }
          : {}),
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
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'Idempotency-Key',
      'X-Guest-Token',
      'x-request-id',
    ],
    exposedHeaders: ['Location', 'Retry-After', 'x-request-id'],
  });
}

export function createRateLimiter({
  windowMs = 60 * 1000,
  max,
  message = 'Quá nhiều yêu cầu, vui lòng thử lại sau',
  keyGenerator,
  skip,
} = {}) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    ...(keyGenerator ? { keyGenerator } : {}),
    ...(skip ? { skip } : {}),
    handler(req, res, next) {
      const resetTime = req.rateLimit?.resetTime;
      const retryAfterSeconds =
        resetTime instanceof Date
          ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000))
          : Math.max(1, Math.ceil(windowMs / 1000));
      res.setHeader('Retry-After', String(retryAfterSeconds));
      return next(new AppError(429, 'RATE_LIMITED', message));
    },
  });
}

const SEAT_POLLING_PATHS_RE = /^\/api\/v1\/(showtimes\/[^/]+\/seats|seat-holds\/active)\/?$/;
const PAYMENT_WEBHOOK_PATH_RE = /^\/api\/v1\/webhooks\/payment\/?$/;

export function createGlobalRateLimiter({
  max = env.GLOBAL_RATE_LIMIT_MAX,
  windowMs = env.GLOBAL_RATE_LIMIT_WINDOW_MS,
  skip,
} = {}) {
  return createRateLimiter({
    windowMs,
    max,
    message: 'Quá nhiều yêu cầu, vui lòng thử lại sau',
    skip:
      skip ??
      ((req) =>
        PAYMENT_WEBHOOK_PATH_RE.test(req.path) ||
        (req.method === 'GET' && SEAT_POLLING_PATHS_RE.test(req.path))),
  });
}

export const globalRateLimiter = createGlobalRateLimiter();

export function createSensitiveAuthRateLimiter({ max } = {}) {
  const resolvedMax = max ?? (env.NODE_ENV === 'test' ? 1000 : 10);
  return createRateLimiter({
    windowMs: 60 * 1000,
    max: resolvedMax,
    message: 'Thao tác quá nhanh, vui lòng chờ 1 phút',
  });
}

export const sensitiveAuthRateLimiter = createSensitiveAuthRateLimiter();

export function createGuestSessionRateLimiter({
  max,
  windowMs = env.GUEST_SESSION_RATE_LIMIT_WINDOW_MS,
} = {}) {
  const resolvedMax = max ?? (env.NODE_ENV === 'test' ? 1000 : env.GUEST_SESSION_RATE_LIMIT_MAX);
  return createRateLimiter({
    windowMs,
    max: resolvedMax,
    message: 'Bạn yêu cầu phiên khách quá nhanh, vui lòng thử lại sau',
  });
}

export function createSeatPollingRateLimiter({
  max = env.SEAT_POLLING_RATE_LIMIT_MAX,
  windowMs = 60 * 1000,
} = {}) {
  return createRateLimiter({
    windowMs,
    max,
    message: 'Tần suất tải sơ đồ ghế quá nhanh, vui lòng chờ giây lát',
  });
}

export function createOwnerRateLimiter({
  max = env.SEAT_HOLD_RATE_LIMIT_MAX,
  windowMs = 60 * 1000,
  message = 'Thao tác giữ ghế quá nhanh, vui lòng thử lại sau',
} = {}) {
  return createRateLimiter({
    windowMs,
    max,
    message,
    keyGenerator(req) {
      if (req.owner?.type === 'customer') return `customer:${req.owner.userId}`;
      if (req.owner?.type === 'guest') return `guest:${req.owner.tokenHash}`;
      return ipKeyGenerator(req.ip || '');
    },
  });
}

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
