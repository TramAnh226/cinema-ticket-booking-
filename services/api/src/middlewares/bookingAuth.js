import crypto from 'node:crypto';
import { jwtVerify } from 'jose';
import { ROLES } from '@cinema/shared';
import { env } from '../config/env.js';
import { db } from '../db/knex.js';
import { AppError } from './errorHandler.js';

const secretKey = new TextEncoder().encode(env.JWT_ACCESS_SECRET);
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const IDEMPOTENCY_TTL_MS = 24 * 60 * 60 * 1000;
const PROCESSING_LOCK_MS = 60 * 1000;

export function hashOpaqueToken(token) {
  return crypto.createHash('sha256').update(String(token)).digest('hex');
}

function stableStringify(value) {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => stableStringify(item)).join(',')}]`;
  }
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`).join(',')}}`;
}

export function hashRequestBody(body) {
  return crypto
    .createHash('sha256')
    .update(stableStringify(body ?? {}))
    .digest('hex');
}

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
  };
}

/**
 * Adapter mặc định tra cứu guest_sessions nếu bảng của Trâm Anh đã tồn tại trong PostgreSQL.
 */
export function createDbGuestSessionResolver(connection = db) {
  return async function resolveGuestSession(guestTokenHash) {
    try {
      const row = await connection('guest_sessions')
        .select('id', 'expires_at')
        .where({ token_hash: guestTokenHash })
        .first();
      if (!row) return null;
      return {
        id: row.id,
        expiresAt: row.expires_at,
      };
    } catch (err) {
      if (err?.code === '42P01') {
        return null;
      }
      throw err;
    }
  };
}

/**
 * Middleware xác thực Customer (JWT) hoặc Guest (X-Guest-Token).
 * - Nếu có Authorization header: luôn ưu tiên JWT, lỗi JWT trả 401 INVALID_TOKEN (không hạ xuống Guest).
 * - Chỉ Customer và Guest được phép đặt/giữ vé; vai trò khác trả 403 FORBIDDEN.
 */
export function createAuthenticateOrGuest({
  verifyJwt = defaultVerifyJwt,
  resolveGuestSession = createDbGuestSessionResolver(),
} = {}) {
  return async function authenticateOrGuest(req, _res, next) {
    const authHeader = req.headers.authorization;
    if (authHeader !== undefined) {
      if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) {
        return next(new AppError(401, 'UNAUTHORIZED', 'Thiếu access token hợp lệ'));
      }
      const token = authHeader.slice(7).trim();
      if (!token) {
        return next(new AppError(401, 'UNAUTHORIZED', 'Token rỗng'));
      }

      let user;
      try {
        user = await verifyJwt(token);
      } catch {
        return next(
          new AppError(401, 'INVALID_TOKEN', 'Access token không hợp lệ hoặc đã hết hạn'),
        );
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
    }

    const guestToken = req.headers['x-guest-token'];
    if (typeof guestToken === 'string' && guestToken.trim()) {
      const guestTokenHash = hashOpaqueToken(guestToken.trim());
      try {
        const session = await resolveGuestSession(guestTokenHash, guestToken.trim());
        if (!session) {
          return next(new AppError(401, 'GUEST_TOKEN_INVALID', 'Guest token không hợp lệ'));
        }
        if (new Date(session.expiresAt).getTime() <= Date.now()) {
          return next(new AppError(401, 'GUEST_TOKEN_EXPIRED', 'Guest token đã hết hạn'));
        }

        req.owner = {
          type: 'guest',
          tokenHash: guestTokenHash,
        };
        req.actor = {
          type: 'guest',
          guestTokenHash,
          role: ROLES.GUEST,
          ownerKey: `guest:${guestTokenHash}`,
        };
        return next();
      } catch (err) {
        return next(err);
      }
    }

    return next(new AppError(401, 'UNAUTHORIZED', 'Thiếu thông tin xác thực'));
  };
}

/**
 * Middleware cho phép Customer JWT (ưu tiên) hoặc Guest không cần token (ví dụ: lookup / payment-sessions bằng contact).
 */
export function createOptionalCustomerActor({ verifyJwt = defaultVerifyJwt } = {}) {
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

    let user;
    try {
      user = await verifyJwt(token);
    } catch {
      return next(new AppError(401, 'INVALID_TOKEN', 'Access token không hợp lệ hoặc đã hết hạn'));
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

/**
 * Chuyển ZodError thành { formErrors, fieldErrors } với khóa phẳng (guest.email, combos.0.quantity)
 * theo đúng quy ước V22 & middleware validate.js dùng chung.
 */
export function formatFlatZodErrors(zodError) {
  const formErrors = [];
  const fieldErrors = Object.create(null);

  for (const issue of zodError.issues) {
    if (!issue.path || issue.path.length === 0) {
      formErrors.push(issue.message);
      continue;
    }
    const key = issue.path.map(String).join('.');
    if (!Object.hasOwn(fieldErrors, key)) {
      fieldErrors[key] = [];
    }
    fieldErrors[key].push(issue.message);
  }

  return {
    formErrors,
    fieldErrors: { ...fieldErrors },
  };
}

/**
 * Validate body theo quy ước V22: trả 422 VALIDATION_ERROR kèm details.fieldErrors khóa phẳng.
 */
export function validateBody422(schema) {
  return (req, _res, next) => {
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) {
      return next(
        new AppError(
          422,
          'VALIDATION_ERROR',
          'Dữ liệu đầu vào không hợp lệ',
          formatFlatZodErrors(parsed.error),
        ),
      );
    }
    req.validatedBody = parsed.data;
    return next();
  };
}

/**
 * Store mặc định trong RAM theo hợp đồng Idempotency-Key V22 (TTL 24h, lock 60s),
 * có cùng giao diện với bảng idempotency_keys để thay thế trực tiếp khi tích hợp.
 */
export function createInMemoryIdempotencyStore() {
  const entries = new Map();

  function makeCompositeKey(ownerKey, operation, key) {
    return `${ownerKey}::${operation}::${key}`;
  }

  return {
    transactional: false,

    async acquire({ ownerKey, operation, key, bodyHash, now = Date.now() }) {
      const composite = makeCompositeKey(ownerKey, operation, key);
      const existing = entries.get(composite);

      if (existing) {
        if (existing.expiresAt <= now) {
          entries.delete(composite);
        } else if (existing.bodyHash !== bodyHash) {
          return { action: 'reused' };
        } else if (existing.state === 'completed') {
          return {
            action: 'replay',
            status: existing.status,
            body: existing.body,
          };
        } else if (existing.lockExpiresAt > now) {
          return { action: 'in_progress' };
        }
      }

      const lockToken = crypto.randomUUID();
      entries.set(composite, {
        state: 'processing',
        lockToken,
        bodyHash,
        lockExpiresAt: now + PROCESSING_LOCK_MS,
        expiresAt: now + IDEMPOTENCY_TTL_MS,
      });

      return {
        action: 'acquired',
        lockToken,
      };
    },

    async record(_trx, { ownerKey, operation, key, lockToken, bodyHash, status, body, now = Date.now() }) {
      const composite = makeCompositeKey(ownerKey, operation, key);
      const existing = entries.get(composite);
      if (existing && existing.lockToken !== lockToken) {
        throw new AppError(409, 'REQUEST_IN_PROGRESS', 'Phiên xử lý đã bị thay thế bởi lần thử mới');
      }
      entries.set(composite, {
        state: 'completed',
        lockToken,
        bodyHash,
        status,
        body,
        lockExpiresAt: now,
        expiresAt: now + IDEMPOTENCY_TTL_MS,
      });
    },

    async updateAfterCommit({ ownerKey, operation, key, lockToken, status, body }) {
      const composite = makeCompositeKey(ownerKey, operation, key);
      const existing = entries.get(composite);
      if (!existing || existing.lockToken !== lockToken || existing.state !== 'completed') {
        return;
      }
      existing.status = status;
      existing.body = body;
    },

    async release({ ownerKey, operation, key, lockToken }) {
      const composite = makeCompositeKey(ownerKey, operation, key);
      const existing = entries.get(composite);
      if (existing && existing.state === 'processing' && existing.lockToken === lockToken) {
        entries.delete(composite);
      }
    },
  };
}

/**
 * Middleware Idempotency-Key theo hợp đồng V22.
 */
export function createIdempotencyMiddleware({ operation, store = createInMemoryIdempotencyStore() } = {}) {
  return async function idempotencyMiddleware(req, res, next) {
    const rawKey = req.headers['idempotency-key'];
    const key = typeof rawKey === 'string' ? rawKey.trim().toLowerCase() : '';
    if (!key || !UUID_REGEX.test(key)) {
      return next(
        new AppError(400, 'INVALID_IDEMPOTENCY_KEY', 'Thiếu hoặc sai định dạng Idempotency-Key (UUID)'),
      );
    }

    const ownerKey =
      req.actor?.ownerKey ||
      (req.owner?.type === 'customer'
        ? `customer:${req.owner.userId}`
        : req.owner?.type === 'guest'
          ? `guest:${req.owner.tokenHash}`
          : 'anonymous');
    const bodyHash = hashRequestBody(req.validatedBody ?? req.body);

    const decision = await store.acquire({
      ownerKey,
      operation,
      key,
      bodyHash,
    });

    if (decision.action === 'reused') {
      return next(
        new AppError(422, 'IDEMPOTENCY_KEY_REUSED', 'Idempotency-Key đã được dùng cho nội dung khác'),
      );
    }

    if (decision.action === 'in_progress') {
      return next(
        new AppError(409, 'REQUEST_IN_PROGRESS', 'Yêu cầu với Idempotency-Key này đang được xử lý'),
      );
    }

    if (decision.action === 'replay') {
      res.set('Cache-Control', 'no-store');
      if (decision.status === 201 && decision.body?.data?.bookingId) {
        res.location(`/api/v1/bookings/${decision.body.data.bookingId}`);
      }
      return res.status(decision.status).json(decision.body);
    }

    const { lockToken } = decision;
    let recorded = false;

    req.idempotency = {
      key,
      transactional: Boolean(store.transactional),
      isRecorded() {
        return recorded;
      },
      markRolledBack() {
        recorded = false;
      },
      async record(trx, { status, body, headers = null }) {
        await store.record(trx, {
          ownerKey,
          operation,
          key,
          lockToken,
          bodyHash,
          status,
          body,
          headers,
        });
        recorded = true;
      },
      async updateAfterCommit({ status, body }) {
        await store.updateAfterCommit({
          ownerKey,
          operation,
          key,
          lockToken,
          status,
          body,
        });
      },
      async recordBusinessError(status, body) {
        if (recorded) return;
        await store.record(null, {
          ownerKey,
          operation,
          key,
          lockToken,
          bodyHash,
          status,
          body,
        });
        recorded = true;
      },
      async release() {
        if (!recorded) {
          await store.release({ ownerKey, operation, key, lockToken });
        }
      },
    };

    res.on('finish', () => {
      if (!recorded) {
        store.release({ ownerKey, operation, key, lockToken }).catch(() => {});
      }
    });

    return next();
  };
}
