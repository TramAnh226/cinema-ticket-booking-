import { Router } from 'express';
import { ipKeyGenerator } from 'express-rate-limit';

import {
  ROLES,
  bookingIdParamsSchema,
  bookingLookupRequestSchema,
  cancelBookingRequestSchema,
  createBookingPaymentSessionSchema,
  createBookingSchema,
  myBookingsQuerySchema,
} from '@cinema/shared';

import { env } from '../../config/env.js';
import { createBookingController } from '../../controllers/api/booking.controller.js';

import {
  authenticate as defaultAuthenticate,
  authenticateOrGuest as defaultAuthenticateOrGuest,
  authorize,
  createOwnerAuthMiddlewares,
} from '../../middlewares/auth.js';
import { createOptionalCustomerActor } from '../../middlewares/bookingAuth.js';
import { idempotency } from '../../middlewares/idempotency.js';
import { createRateLimiter, noStorePersonalData } from '../../middlewares/security.js';
import { validateBody, validateParams, validateQuery } from '../../middlewares/validate.js';

import { createBookingModel } from '../../models/booking.model.js';
import { defaultNotificationClient } from '../../services/notification.client.js';
import { defaultPaymentClient } from '../../services/payment.client.js';

function createLookupRateLimiters(max) {
  const resolvedMax = max ?? (env.NODE_ENV === 'test' ? 1000 : 10);
  const windowMs = 60 * 1000;
  const message = 'Bạn tra cứu quá nhanh, vui lòng thử lại sau.';

  return [
    // Giới hạn theo IP.
    createRateLimiter({
      windowMs,
      max: resolvedMax,
      message,
    }),

    // Giới hạn theo IP + bookingCode.
    createRateLimiter({
      windowMs,
      max: resolvedMax,
      message,
      keyGenerator: (req) => {
        const code = String(req.body?.bookingCode ?? '')
          .trim()
          .toUpperCase();

        return `${ipKeyGenerator(req.ip || '')}:${code}`;
      },
    }),
  ];
}

export function createBookingRouter({
  bookingModel = createBookingModel(undefined, {
    paymentTtlSeconds: env.BOOKING_PAYMENT_TTL_SECONDS,
    expiryBufferSeconds: env.BOOKING_EXPIRY_BUFFER_SECONDS,
  }),
  paymentClient = defaultPaymentClient,
  notificationClient = defaultNotificationClient,
  guestSessionModel,
  authenticate = defaultAuthenticate,
  authenticateOrGuest,
  optionalCustomerActor = createOptionalCustomerActor(),
  idempotencyModel,
  lookupRateLimitMax,
} = {}) {
  const router = Router();

  const controller = createBookingController({
    bookingModel,
    paymentClient,
    notificationClient,
  });

  const resolvedAuthenticateOrGuest =
    authenticateOrGuest ??
    (guestSessionModel
      ? createOwnerAuthMiddlewares({ guestSessionModel }).authenticateOrGuest
      : defaultAuthenticateOrGuest);

  const bookingIdempotency = idempotency({
    operation: 'POST /api/v1/bookings',
    ...(idempotencyModel ? { idempotencyModel } : {}),
  });

  const lookupRateLimiters = createLookupRateLimiters(lookupRateLimitMax);

  // 1. Customer / Guest tạo Booking từ Hold.
  router.post(
    '/bookings',
    noStorePersonalData,
    resolvedAuthenticateOrGuest,
    validateBody(createBookingSchema),
    bookingIdempotency,
    controller.createBooking,
  );

  // 2. Customer / Guest tạo hoặc lấy lại Payment Session.
  router.post(
    '/bookings/:id/payment-sessions',
    noStorePersonalData,
    validateParams(bookingIdParamsSchema),
    optionalCustomerActor,
    validateBody(createBookingPaymentSessionSchema.optional()),
    controller.createPaymentSession,
  );

  // 3. Tra cứu vé bằng bookingCode.
  // Đặt trước những route động để dễ kiểm soát thứ tự.
  router.post(
    '/bookings/lookup',
    noStorePersonalData,
    ...lookupRateLimiters,
    optionalCustomerActor,
    validateBody(bookingLookupRequestSchema),
    controller.lookupBooking,
  );

  // 4. Customer xem lịch sử đặt vé.
  router.get(
    '/bookings/me',
    noStorePersonalData,
    authenticate,
    authorize(ROLES.CUSTOMER),
    validateQuery(myBookingsQuerySchema),
    controller.listMyBookings,
  );

  // 5. Customer xem chi tiết vé và QR.
  router.get(
    '/bookings/:id',
    noStorePersonalData,
    authenticate,
    authorize(ROLES.CUSTOMER),
    validateParams(bookingIdParamsSchema),
    controller.getMyBooking,
  );

  // 6. Customer / Guest hủy vé.
  router.post(
    '/bookings/:id/cancel',
    noStorePersonalData,
    validateParams(bookingIdParamsSchema),
    optionalCustomerActor,
    validateBody(cancelBookingRequestSchema.optional()),
    controller.cancelBooking,
  );

  return router;
}
