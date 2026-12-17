import crypto from 'node:crypto';
import { z } from 'zod';
import { env } from '../config/env.js';
import { createKnexIdempotencyModel } from '../models/idempotency.model.js';
import { AppError } from './errorHandler.js';

const uuidSchema = z.string().uuid();
const defaultIdempotencyModel = createKnexIdempotencyModel();

/**
 * Chuẩn hóa JSON theo thứ tự khóa ổn định để hash body nhất quán.
 */
export function canonicalJsonStringify(value) {
  if (value === null || value === undefined) return 'null';
  if (typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJsonStringify(item)).join(',')}]`;
  }
  const keys = Object.keys(value)
    .filter((k) => value[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJsonStringify(value[k])}`).join(',')}}`;
}

export function hashIdempotencyRequest(body) {
  return crypto
    .createHash('sha256')
    .update(canonicalJsonStringify(body ?? null))
    .digest('hex');
}

function resolveOwnerKey(req) {
  if (req.owner?.type === 'customer') return `customer:${req.owner.userId}`;
  if (req.owner?.type === 'guest') return `guest:${req.owner.tokenHash}`;
  if (req.user?.id) return `customer:${req.user.id}`;
  return null;
}

/**
 * Middleware Idempotency-Key dùng chung cho POST /seat-holds và POST /bookings.
 */
export function idempotency({
  operation,
  idempotencyModel = defaultIdempotencyModel,
  ttlSeconds = env.IDEMPOTENCY_TTL_SECONDS,
  lockTtlSeconds = env.IDEMPOTENCY_LOCK_TTL_SECONDS,
} = {}) {
  if (!operation) {
    throw new Error('idempotency middleware requires an operation name');
  }

  return async (req, res, next) => {
    const rawKey = req.get('Idempotency-Key');
    const parsedKey = uuidSchema.safeParse(rawKey?.trim());
    if (!parsedKey.success) {
      return next(
        new AppError(
          400,
          'INVALID_IDEMPOTENCY_KEY',
          'Thiếu hoặc sai định dạng Idempotency-Key (UUID)',
        ),
      );
    }

    const ownerKey = resolveOwnerKey(req);
    if (!ownerKey) {
      return next(new AppError(401, 'UNAUTHORIZED', 'Không xác định được chủ sở hữu yêu cầu'));
    }

    const idempotencyKey = parsedKey.data.toLowerCase();
    const requestHash = hashIdempotencyRequest(req.validatedBody ?? req.body);
    const lockToken = crypto.randomUUID();
    const now = new Date();
    const lockExpiresAt = new Date(now.getTime() + lockTtlSeconds * 1000);
    const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);

    try {
      const result = await idempotencyModel.acquire({
        ownerKey,
        operation,
        idempotencyKey,
        requestHash,
        lockToken,
        lockExpiresAt,
        expiresAt,
        now,
      });

      if (result.outcome === 'reused_different_body') {
        return next(
          new AppError(
            422,
            'IDEMPOTENCY_KEY_REUSED',
            'Idempotency-Key đã được sử dụng cho nội dung khác',
          ),
        );
      }

      if (result.outcome === 'in_progress') {
        return next(
          new AppError(
            409,
            'REQUEST_IN_PROGRESS',
            'Yêu cầu với Idempotency-Key này đang được xử lý',
          ),
        );
      }

      if (result.outcome === 'replay') {
        const headers = result.record.response_headers || {};
        for (const [headerName, headerValue] of Object.entries(headers)) {
          if (headerValue !== undefined && headerValue !== null) {
            res.setHeader(headerName, String(headerValue));
          }
        }
        return res.status(result.record.response_status).json(result.record.response_body);
      }

      req.idempotency = {
        key: idempotencyKey,
        operation,
        lockToken,
        async record(trx, { status, body, headers = null }) {
          return idempotencyModel.recordInTransaction(trx, {
            ownerKey,
            operation,
            idempotencyKey,
            lockToken,
            status,
            body,
            headers,
          });
        },
      };

      let settled = false;
      const origJson = res.json.bind(res);

      res.json = function patchedJson(body) {
        res.json = origJson;
        settled = true;

        const status = res.statusCode;
        const shouldPersist =
          (status >= 200 && status < 300) || status === 409 || status === 422;

        const headersToSave = {};
        const location = res.getHeader('location');
        if (location) headersToSave.Location = String(location);
        const cacheControl = res.getHeader('cache-control');
        if (cacheControl) headersToSave['Cache-Control'] = String(cacheControl);

        const persistTask = shouldPersist
          ? idempotencyModel.saveResult({
              ownerKey,
              operation,
              idempotencyKey,
              lockToken,
              status,
              body,
              headers: Object.keys(headersToSave).length > 0 ? headersToSave : null,
            })
          : idempotencyModel.releaseProcessing({
              ownerKey,
              operation,
              idempotencyKey,
              lockToken,
            });

        Promise.resolve(persistTask)
          .catch((err) => {
            req.log?.error(
              { err, requestId: req.id, operation, idempotencyKey },
              'Failed to persist or release idempotency record',
            );
          })
          .finally(() => origJson(body));

        return res;
      };

      res.on('finish', () => {
        if (!settled) {
          settled = true;
          Promise.resolve(
            idempotencyModel.releaseProcessing({
              ownerKey,
              operation,
              idempotencyKey,
              lockToken,
            }),
          ).catch((err) => {
            req.log?.error(
              { err, requestId: req.id, operation, idempotencyKey },
              'Failed to release idempotency processing lock',
            );
          });
        }
      });

      return next();
    } catch (err) {
      return next(err);
    }
  };
}
