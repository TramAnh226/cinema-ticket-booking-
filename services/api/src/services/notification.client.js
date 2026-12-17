import crypto from 'node:crypto';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { signNotificationServiceToken } from './token.service.js';

// Namespace UUID v4 cố định chốt với Trâm Anh & Thảo Nguyên (Issue #9) để sinh UUID v5 cho Notification Idempotency-Key.
export const NOTIFICATION_UUID_NAMESPACE = 'd94b7d20-5e1c-4a47-9c9f-7b2b5f8e1a01';
const DEFAULT_RETRY_DELAYS_MS = [1000, 5000, 30000];

/**
 * Sinh UUID v5 ổn định theo RFC 4122 từ `${bookingId}:${template}`.
 */
export function createNotificationIdempotencyKey(
  bookingId,
  template,
  namespace = NOTIFICATION_UUID_NAMESPACE,
) {
  const nsBytes = Buffer.from(namespace.replaceAll('-', ''), 'hex');
  const nameBytes = Buffer.from(`${String(bookingId)}:${String(template)}`, 'utf8');
  const hash = crypto.createHash('sha1').update(nsBytes).update(nameBytes).digest();

  // Set version 5 (0101) and RFC 4122 variant (10xx)
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;

  const hex = hash.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function sleep(ms) {
  if (!ms || ms <= 0) return Promise.resolve();
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableStatus(status) {
  return status === 429 || status >= 500;
}

/**
 * Tạo client gọi Notification Service bằng Ed25519 Service Token (hạn 60s).
 */
export function createNotificationClient({
  baseUrl = env.NOTIFICATION_SERVICE_URL,
  getPrivateKeyPem = () => env.SERVICE_TOKEN_PRIVATE_KEY_PEM,
  fetchImpl = fetch,
  retryDelaysMs = DEFAULT_RETRY_DELAYS_MS,
  timeoutMs = 5000,
} = {}) {
  const normalizedBaseUrl = baseUrl.replace(/\/$/, '');
  async function sendTemplate({ template, to, data, idempotencyKey, requestId, maxRetries = 0 }) {
    const attempts = 1 + Math.max(0, maxRetries);

    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const serviceToken = await signNotificationServiceToken({
        privateKeyPem: getPrivateKeyPem(),
        scope: 'mail:send',
      });

      if (!serviceToken) {
        logger.warn(
          { requestId, template },
          'SERVICE_TOKEN_PRIVATE_KEY_PEM chưa cấu hình, bỏ qua gửi email thông báo',
        );
        return { sent: false, skipped: true };
      }

      try {
        const res = await fetchImpl(`${normalizedBaseUrl}/api/v1/notifications/send`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${serviceToken}`,
            ...(requestId ? { 'x-request-id': requestId } : {}),
            ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
          },
          body: JSON.stringify({
            template,
            to,
            data,
          }),
          signal: AbortSignal.timeout(timeoutMs),
        });

        if (res.ok) {
          const body = await res.json().catch(() => null);
          return {
            sent: true,
            accepted: Boolean(body?.accepted ?? true),
            emailLogId: body?.emailLogId ?? null,
          };
        }

        const canRetry = attempt < attempts - 1 && isRetryableStatus(res.status);
        logger.error(
          { requestId, template, status: res.status, attempt: attempt + 1, willRetry: canRetry },
          'Notification Service trả về lỗi khi gửi email',
        );

        if (!canRetry) {
          return { sent: false, status: res.status };
        }
      } catch (err) {
        const canRetry = attempt < attempts - 1;
        logger.error(
          { requestId, template, err: err?.message, attempt: attempt + 1, willRetry: canRetry },
          'Không kết nối được Notification Service',
        );

        if (!canRetry) {
          return { sent: false };
        }
      }

      const delay = retryDelaysMs[attempt] ?? retryDelaysMs[retryDelaysMs.length - 1] ?? 0;
      await sleep(delay);
    }

    return { sent: false };
  }

  return {
    async sendVerificationEmail({ to, fullName, verifyUrl, requestId }) {
      return sendTemplate({
        template: 'verify-email',
        to,
        data: {
          fullName,
          verifyUrl,
        },
        requestId,
        maxRetries: 0,
      });
    },

    async sendPasswordResetEmail({ to, fullName, resetUrl, requestId }) {
      return sendTemplate({
        template: 'reset-password',
        to,
        data: { fullName, resetUrl },
        requestId,
        maxRetries: 0,
      });
    },

    async sendTicketIssued({ bookingId, to, data, requestId }) {
      return sendTemplate({
        template: 'ticket-issued',
        to,
        data,
        idempotencyKey: createNotificationIdempotencyKey(bookingId, 'ticket-issued'),
        requestId,
        maxRetries: 3,
      });
    },

    async sendBookingCancelled({ bookingId, to, data, requestId }) {
      return sendTemplate({
        template: 'booking-cancelled',
        to,
        data,
        idempotencyKey: createNotificationIdempotencyKey(bookingId, 'booking-cancelled'),
        requestId,
        maxRetries: 3,
      });
    },
  };
}

export const defaultNotificationClient = createNotificationClient();
