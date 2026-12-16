import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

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
      description,
      expiresAt,
      idempotencyKey,
      requestId,
    }) {
      const returnUrl = `${primaryOrigin.replace(/\/$/, '')}/lookup?bookingCode=${encodeURIComponent(
        bookingCode,
      )}`;

      try {
        const response = await fetchImpl(`${baseUrl.replace(/\/$/, '')}/api/v1/payments/sessions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
            ...(requestId ? { 'x-request-id': requestId } : {}),
          },
          body: JSON.stringify({
            bookingRef: bookingId,
            amount,
            currency: 'VND',
            description: description || `Thanh toán đơn đặt vé ${bookingCode}`,
            expiresAt: expiresAt instanceof Date ? expiresAt.toISOString() : expiresAt,
            returnUrl,
            ...(idempotencyKey ? { idempotencyKey } : {}),
          }),
          signal: AbortSignal.timeout(5000),
        });

        const payload = await response.json().catch(() => null);
        if (!response.ok || !payload?.paymentUrl) {
          logger.error(
            { requestId, bookingId, status: response.status },
            'Payment Service trả về lỗi khi tạo phiên thanh toán',
          );
          return null;
        }

        return {
          sessionId: payload.sessionId ?? null,
          paymentUrl: payload.paymentUrl,
          expiresAt: payload.expiresAt ?? null,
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
