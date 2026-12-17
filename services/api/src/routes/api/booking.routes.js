import { Router } from 'express';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';

import {
  ROLES,
  bookingIdParamsSchema,
  bookingLookupRequestSchema,
  cancelBookingRequestSchema,
  createBookingPaymentSessionSchema,
  createBookingSchema,
  myBookingsQuerySchema,
  staffCheckInRequestSchema,
  staffShowtimeParamsSchema,
} from '@cinema/shared';

import { env } from '../../config/env.js';
import { createBookingController } from '../../controllers/api/booking.controller.js';

import { authenticate, authorize, scopeToCinema } from '../../middlewares/auth.js';
import { AppError } from '../../middlewares/errorHandler.js';

import {
  createAuthenticateOrGuest,
  createIdempotencyMiddleware,
  createOptionalCustomerActor,
  validateBody422,
} from '../../middlewares/bookingAuth.js';

import { noStorePersonalData } from '../../middlewares/security.js';

import {
  validateParams,
  validateQuery,
} from '../../middlewares/validate.js';

import { createBookingModel } from '../../models/booking.model.js';
import { defaultPaymentClient } from '../../services/payment.client.js';

function createLookupRateLimiters(max) {
  const resolvedMax = max ?? (env.NODE_ENV === 'test' ? 1000 : 10);
  const windowMs = 60 * 1000;

  const options = {
    windowMs,
    max: resolvedMax,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler(req, res) {
      const retryAfterSeconds = Math.ceil(windowMs / 1000);
      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message: 'Bạn tra cứu quá nhanh, vui lòng thử lại sau.',
          requestId: req.id,
        },
      });
    },
  };

  return [
    // Giới hạn theo IP.
    rateLimit(options),

    // Giới hạn theo IP + bookingCode.
    rateLimit({
      ...options,
      keyGenerator: (req) => {
        const code = String(req.body?.bookingCode ?? '')
          .trim()
          .toUpperCase();

        return `${ipKeyGenerator(req.ip)}:${code}`;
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
  notificationClient,
  authenticateOrGuest = createAuthenticateOrGuest(),
  optionalCustomerActor = createOptionalCustomerActor(),
  idempotencyStore,
  lookupRateLimitMax,
} = {}) {
  const router = Router();

  const controller = createBookingController({
    bookingModel,
    paymentClient,
    notificationClient,
  });

  const bookingIdempotency = createIdempotencyMiddleware({
    operation: 'POST /api/v1/bookings',
    store: idempotencyStore,
  });

  const lookupRateLimiters = createLookupRateLimiters(
    lookupRateLimitMax,
  );

  // 1. Customer / Guest tạo Booking từ Hold.
  router.post(
    '/bookings',
    noStorePersonalData,
    authenticateOrGuest,
    validateBody422(createBookingSchema),
    bookingIdempotency,
    controller.createBooking,
  );

  // 2. Customer / Guest tạo hoặc lấy lại Payment Session.
  router.post(
    '/bookings/:id/payment-sessions',
    noStorePersonalData,
    validateParams(bookingIdParamsSchema),
    optionalCustomerActor,
    validateBody422(createBookingPaymentSessionSchema),
    controller.createPaymentSession,
  );

  // 3. Tra cứu vé bằng bookingCode.
  // Đặt trước những route động để dễ kiểm soát thứ tự.
  router.post(
    '/bookings/lookup',
    noStorePersonalData,
    ...lookupRateLimiters,
    optionalCustomerActor,
    validateBody422(bookingLookupRequestSchema),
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
    validateBody422(cancelBookingRequestSchema.optional()),
    controller.cancelBooking,
  );

  const loadStaffBooking = async (req, _res, next) => {
    try {
      const booking = await bookingModel.findBookingByCodeForStaff(req.validatedBody.bookingCode);
      if (!booking) throw new AppError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn đặt vé');
      req.staffBooking = booking;
      next();
    } catch (error) {
      next(error);
    }
  };

  const loadStaffShowtimeCinema = async (req, _res, next) => {
    try {
      const cinemaId = await bookingModel.findCinemaIdForShowtime(
        req.validatedParams.showtimeId,
      );
      if (!cinemaId) throw new AppError(404, 'SHOWTIME_NOT_FOUND', 'Không tìm thấy suất chiếu');
      req.staffCinemaId = cinemaId;
      next();
    } catch (error) {
      next(error);
    }
  };

  const staffRoles = authorize(ROLES.STAFF, ROLES.MANAGER, ROLES.ADMIN);
  router.post(
    '/staff/bookings/check-in',
    noStorePersonalData,
    authenticate,
    staffRoles,
    validateBody422(staffCheckInRequestSchema),
    loadStaffBooking,
    scopeToCinema((req) => req.staffBooking.cinemaId),
    controller.checkInBooking,
  );

  router.get(
    '/staff/showtimes',
    noStorePersonalData,
    authenticate,
    staffRoles,
    controller.listStaffShowtimes,
  );

  router.get(
    '/staff/showtimes/:showtimeId/audience',
    noStorePersonalData,
    authenticate,
    staffRoles,
    validateParams(staffShowtimeParamsSchema),
    loadStaffShowtimeCinema,
    scopeToCinema((req) => req.staffCinemaId),
    controller.listShowtimeAudience,
  );

  return router;
}
