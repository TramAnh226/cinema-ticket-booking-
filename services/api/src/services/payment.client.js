import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

// Namespace UUID v4 cố định chốt với Thảo Nguyên (Issue #12) để sinh UUID v5 cho Payment Idempotency-Key.
export const PAYMENT_UUID_NAMESPACE = '8b6d5a10-2c4e-4f8a-9b1c-3d7e9f0a2b4c';

/**
 * Sinh UUID v5 ổn định theo RFC 4122 từ `${bookingId}:${attemptNumber}`.
 */
export function createPaymentIdempotencyKey(
  bookingId,
  attemptNumber = 1,
  namespace = PAYMENT_UUID_NAMESPACE,
) {
  const nsBytes = Buffer.from(namespace.replaceAll('-', ''), 'hex');
  const nameBytes = Buffer.from(`${String(bookingId)}:${Number(attemptNumber)}`, 'utf8');
  const hash = crypto.createHash('sha1').update(nsBytes).update(nameBytes).digest();

  // Set version 5 (0101) and RFC 4122 variant (10xx)
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;

  const hex = hash.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

/**
 * Client gọi Payment Service (POST /api/v1/payments/sessions) bằng x-api-key.
 */
export function createPaymentClient({
  baseUrl = env.PAYMENT_SERVICE_URL,
  apiKey = env.PAYMENT_API_KEY,
  clientOrigin = env.CLIENT_ORIGIN,
  fetchImpl = fetch,
} = {}) {
  const primaryOrigin =
    clientOrigin
      .split(',')
      .map((s) => s.trim())
      .find(Boolean) || 'http://localhost:5173';

  return {
    async createSession({
      bookingId,
      bookingCode,
      amount,
      expiresAt,
      idempotencyKey,
      requestId,
    }) {
      const returnUrl = `${primaryOrigin.replace(/\/$/, '')}/lookup?bookingCode=${encodeURIComponent(
        bookingCode,
      )}`;
      const expiresAtIso =
        expiresAt instanceof Date
          ? expiresAt.toISOString()
          : typeof expiresAt === 'string' && expiresAt.trim()
            ? new Date(expiresAt).toISOString()
            : undefined;

      try {
        const response = await fetchImpl(
          `${baseUrl.replace(/\/$/, '')}/api/v1/payments/sessions`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-api-key': apiKey,
              ...(idempotencyKey
                ? { 'Idempotency-Key': idempotencyKey }
                : {}),
              ...(requestId ? { 'x-request-id': requestId } : {}),
            },
            body: JSON.stringify({
              bookingRef: bookingId,
              bookingCode,
              amount,
              currency: 'VND',
              returnUrl,
              ...(expiresAtIso ? { expiresAt: expiresAtIso } : {}),
            }),
            signal: AbortSignal.timeout(5000),
          },
        );

        const payload = await response.json().catch(() => null);

        if (
          !response.ok ||
          !payload?.sessionId ||
          !payload?.paymentUrl ||
          !payload?.expiresAt
        ) {
          logger.error(
            { requestId, bookingId, status: response.status },
            'Payment Service trả về lỗi khi tạo phiên thanh toán',
          );

          return null;
        }

        return {
          sessionId: payload.sessionId,
          paymentUrl: payload.paymentUrl,
          expiresAt: payload.expiresAt,
        };
      } catch (err) {
        logger.error(
          { requestId, bookingId, err: err?.message },
          'Không kết nối được Payment Service để tạo phiên thanh toán',
        );

        return null;
      }
    },
  };
}

export const defaultPaymentClient = createPaymentClient();
