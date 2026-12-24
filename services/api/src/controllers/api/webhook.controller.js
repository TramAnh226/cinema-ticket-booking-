import { BOOKING_STATUSES, paymentWebhookSchema } from '@cinema/shared';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { AppError } from '../../middlewares/errorHandler.js';
import { formatValidationDetails } from '../../middlewares/validate.js';
import { createKnexWebhookModel } from '../../models/webhook.model.js';
import { defaultNotificationClient } from '../../services/notification.client.js';
import { verifyPaymentWebhookSignature } from '../../utils/webhookHmac.js';

export function createWebhookController({
  webhookModel = createKnexWebhookModel(),
  notificationClient = defaultNotificationClient,
  getWebhookSecret = () => env.PAYMENT_WEBHOOK_SECRET,
} = {}) {
  return {
    async handlePaymentWebhook(req, res, next) {
      try {
        const headerEventId = req.get('X-Event-Id')?.trim();
        const headerTimestamp = req.get('X-Timestamp')?.trim();
        const headerSignature = req.get('X-Signature')?.trim();

        if (!headerEventId || !headerTimestamp || !headerSignature) {
          return next(
            new AppError(401, 'UNAUTHORIZED', 'Thiếu header xác thực webhook thanh toán'),
          );
        }

        const rawBody = Buffer.isBuffer(req.body)
          ? req.body.toString('utf8')
          : typeof req.body === 'string'
            ? req.body
            : '';

        const verification = verifyPaymentWebhookSignature({
          eventId: headerEventId,
          timestamp: headerTimestamp,
          rawBody,
          signature: headerSignature,
          secret: getWebhookSecret(),
        });

        if (!verification.valid) {
          const code =
            verification.reason === 'TIMESTAMP_EXPIRED'
              ? 'WEBHOOK_TIMESTAMP_EXPIRED'
              : 'INVALID_WEBHOOK_SIGNATURE';
          return next(new AppError(401, code, 'Chữ ký hoặc dấu thời gian webhook không hợp lệ'));
        }

        let parsedJson;
        try {
          parsedJson = JSON.parse(rawBody);
        } catch {
          return next(
            new AppError(400, 'MALFORMED_JSON', 'Nội dung JSON webhook không đúng cú pháp'),
          );
        }

        const validated = paymentWebhookSchema.safeParse(parsedJson);
        if (!validated.success) {
          return next(
            new AppError(
              422,
              'VALIDATION_ERROR',
              'Dữ liệu webhook không hợp lệ',
              formatValidationDetails(validated.error),
            ),
          );
        }

        const payload = validated.data;
        if (payload.eventId !== headerEventId) {
          return next(
            new AppError(422, 'VALIDATION_ERROR', 'eventId trong body không khớp X-Event-Id', {
              formErrors: [],
              fieldErrors: { eventId: ['eventId không khớp với header X-Event-Id'] },
            }),
          );
        }

        const txResult = await webhookModel.withTransaction(async (trx) => {
          const alreadyProcessed = await webhookModel.hasProcessedEvent(trx, payload.eventId);
          if (alreadyProcessed) {
            return { duplicate: true, notifyTicket: false, ticketData: null };
          }

          const booking = await webhookModel.findBookingByIdForUpdate(trx, payload.bookingRef);
          if (!booking) {
            throw new AppError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn đặt vé');
          }

          if (Number(booking.totalAmount) !== payload.amount) {
            throw new AppError(422, 'AMOUNT_MISMATCH', 'Số tiền webhook không khớp tổng tiền đơn', {
              formErrors: [],
              fieldErrors: { amount: ['Số tiền không khớp đơn đặt vé'] },
            });
          }

          if (
            payload.currency &&
            booking.currency &&
            payload.currency !== String(booking.currency).toUpperCase()
          ) {
            throw new AppError(422, 'CURRENCY_MISMATCH', 'Loại tiền tệ không khớp đơn đặt vé');
          }

          if (
            booking.status === BOOKING_STATUSES.PENDING_PAYMENT &&
            booking.paymentSessionId &&
            booking.paymentSessionId !== payload.sessionId
          ) {
            if (payload.type === 'payment.succeeded') {
              logger.warn(
                {
                  code: 'LATE_PAYMENT',
                  reason: 'STALE_PAYMENT_SESSION',
                  requestId: req.id,
                  eventId: payload.eventId,
                  bookingId: booking.id,
                  sessionId: payload.sessionId,
                  expectedSessionId: booking.paymentSessionId,
                  amount: payload.amount,
                  bookingStatus: booking.status,
                },
                'LATE_PAYMENT: nhận payment.succeeded từ phiên thanh toán cũ khi đơn đang chờ phiên mới',
              );
            }
            throw new AppError(422, 'SESSION_MISMATCH', 'sessionId không khớp đơn đặt vé', {
              formErrors: [],
              fieldErrors: { sessionId: ['Phiên thanh toán không khớp đơn đặt vé'] },
            });
          }

          const claimed = await webhookModel.markEventProcessed(trx, payload.eventId);
          if (!claimed) {
            return { duplicate: true, notifyTicket: false, ticketData: null };
          }

          if (payload.type === 'payment.succeeded') {
            if (
              booking.status === BOOKING_STATUSES.EXPIRED ||
              booking.status === BOOKING_STATUSES.CANCELLED
            ) {
              logger.warn(
                {
                  code: 'LATE_PAYMENT',
                  requestId: req.id,
                  eventId: payload.eventId,
                  bookingId: booking.id,
                  sessionId: payload.sessionId,
                  expectedSessionId: booking.paymentSessionId,
                  amount: payload.amount,
                  bookingStatus: booking.status,
                },
                'LATE_PAYMENT: nhận payment.succeeded cho đơn đã hết hạn hoặc đã hủy',
              );
              return { duplicate: false, notifyTicket: false, ticketData: null };
            }

            if (
              booking.status === BOOKING_STATUSES.CONFIRMED ||
              booking.status === BOOKING_STATUSES.CHECKED_IN
            ) {
              if (booking.paymentSessionId && booking.paymentSessionId !== payload.sessionId) {
                logger.warn(
                  {
                    code: 'LATE_PAYMENT',
                    reason: 'ALREADY_CONFIRMED_OTHER_SESSION',
                    requestId: req.id,
                    eventId: payload.eventId,
                    bookingId: booking.id,
                    sessionId: payload.sessionId,
                    expectedSessionId: booking.paymentSessionId,
                    amount: payload.amount,
                    bookingStatus: booking.status,
                  },
                  'LATE_PAYMENT: nhận payment.succeeded từ phiên khác cho đơn đã xác nhận',
                );
              }
              return { duplicate: false, notifyTicket: false, ticketData: null };
            }

            if (booking.status === BOOKING_STATUSES.PENDING_PAYMENT) {
              await webhookModel.transitionBooking(trx, {
                bookingId: booking.id,
                to: BOOKING_STATUSES.CONFIRMED,
                actor: 'webhook',
                sessionId: payload.sessionId,
                occurredAt: payload.occurredAt,
              });

              const ticketData = await webhookModel.getTicketNotificationData(trx, booking.id);
              return { duplicate: false, notifyTicket: Boolean(ticketData), ticketData };
            }
          }

          if (payload.type === 'payment.failed') {
            if (
              booking.status === BOOKING_STATUSES.PENDING_PAYMENT &&
              typeof webhookModel.markPaymentSessionFailed === 'function'
            ) {
              await webhookModel.markPaymentSessionFailed(trx, {
                bookingId: booking.id,
                sessionId: payload.sessionId,
                occurredAt: payload.occurredAt,
              });
            }
            return { duplicate: false, notifyTicket: false, ticketData: null };
          }

          if (payload.type === 'payment.expired') {
            if (
              booking.status === BOOKING_STATUSES.PENDING_PAYMENT &&
              typeof webhookModel.markPaymentSessionExpired === 'function'
            ) {
              await webhookModel.markPaymentSessionExpired(trx, {
                bookingId: booking.id,
                sessionId: payload.sessionId,
                occurredAt: payload.occurredAt,
              });
            }
            return { duplicate: false, notifyTicket: false, ticketData: null };
          }

          return { duplicate: false, notifyTicket: false, ticketData: null };
        });

        res.status(200).json({
          received: true,
          duplicate: txResult.duplicate,
        });

        if (txResult.notifyTicket && txResult.ticketData) {
          Promise.resolve(
            notificationClient.sendTicketIssued({
              bookingId: txResult.ticketData.bookingId,
              to: txResult.ticketData.to,
              data: txResult.ticketData.data,
              requestId: req.id,
            }),
          ).catch((notifyErr) => {
            logger.error(
              {
                requestId: req.id,
                bookingId: txResult.ticketData.bookingId,
                err: notifyErr?.message,
              },
              'Lỗi gửi email vé sau khi xác nhận webhook thanh toán',
            );
          });
        }

        return undefined;
      } catch (err) {
        return next(err);
      }
    },
  };
}
