import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { signNotificationServiceToken } from './token.service.js';

/**
 * Tạo client gọi Notification Service bằng Ed25519 Service Token (hạn 60s).
 */
export function createNotificationClient({
  baseUrl = env.NOTIFICATION_SERVICE_URL,
  getPrivateKeyPem = () => env.SERVICE_TOKEN_PRIVATE_KEY_PEM,
  fetchImpl = fetch,
} = {}) {
  return {
    async sendVerificationEmail({ to, fullName, verifyUrl, requestId }) {
      const serviceToken = await signNotificationServiceToken({
        privateKeyPem: getPrivateKeyPem(),
        scope: 'mail:send',
      });

      if (!serviceToken) {
        logger.warn(
          { requestId },
          'SERVICE_TOKEN_PRIVATE_KEY_PEM chưa cấu hình, bỏ qua gửi email xác thực',
        );
        return { sent: false, skipped: true };
      }

      try {
        const res = await fetchImpl(`${baseUrl}/api/v1/notifications/send`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${serviceToken}`,
            ...(requestId ? { 'x-request-id': requestId } : {}),
          },
          body: JSON.stringify({
            template: 'verify-email',
            to,
            data: {
              fullName,
              verifyUrl,
            },
          }),
          signal: AbortSignal.timeout(5000),
        });

        if (!res.ok) {
          logger.error(
            { requestId, status: res.status },
            'Notification Service trả về lỗi khi gửi email xác thực',
          );
          return { sent: false };
        }

        return { sent: true };
      } catch (err) {
        logger.error({ requestId, err: err?.message }, 'Không kết nối được Notification Service');
        return { sent: false };
      }
    },


    async sendBookingCancelled({ bookingId, to, data, requestId }) {
      try {
        const serviceToken = await signNotificationServiceToken({
          privateKeyPem: getPrivateKeyPem(),
          scope: 'mail:send',
        });

        if (!serviceToken) {
          logger.warn(
            { requestId, bookingId },
            'SERVICE_TOKEN_PRIVATE_KEY_PEM chưa cấu hình, bỏ qua gửi email hủy vé',
          );
          return { sent: false, skipped: true };
        }

        const res = await fetchImpl(
          `${baseUrl.replace(/\/$/, '')}/api/v1/notifications/send`,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${serviceToken}`,
              ...(requestId ? { 'x-request-id': requestId } : {}),
            },
            body: JSON.stringify({
              template: 'booking-cancelled',
              to,
              data,
            }),
            signal: AbortSignal.timeout(5000),
          },
        );

        if (!res.ok) {
          logger.error(
            { requestId, bookingId, status: res.status },
            'Notification Service trả về lỗi khi gửi email hủy vé',
          );
          return { sent: false };
        }

        return { sent: true };
      } catch (err) {
        logger.error(
          { requestId, bookingId, err: err?.message },
          'Không kết nối được Notification Service khi gửi email hủy vé',
        );
        return { sent: false };
      }
    },

  };
}

export const defaultNotificationClient = createNotificationClient();
