import { Router } from 'express';
import { ipKeyGenerator } from 'express-rate-limit';

import {
  ROLES,
  adminBookingsQuerySchema,
  adminCancelBookingRequestSchema,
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

import {
  authenticate as defaultAuthenticate,
  authenticateOrGuest as defaultAuthenticateOrGuest,
  authorize,
  createOwnerAuthMiddlewares,
  scopeToCinema,
} from '../../middlewares/auth.js';
import { AppError } from '../../middlewares/errorHandler.js';

import { createOptionalCustomerActor } from '../../middlewares/bookingAuth.js';
import { idempotency } from '../../middlewares/idempotency.js';
import {
  createOwnerRateLimiter,
  createRateLimiter,
  noStorePersonalData,
} from '../../middlewares/security.js';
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

function createBookingIdActionRateLimiters({ max, defaultMax, message }) {
  const resolvedMax = max ?? (env.NODE_ENV === 'test' ? 1000 : defaultMax);
  const windowMs = 60 * 1000;

  return [
    // Giới hạn theo IP.
    createRateLimiter({
      windowMs,
      max: resolvedMax,
      message,
    }),

    // Giới hạn theo IP + bookingId để tránh dò contact hoặc spam thao tác lên cùng một đơn.
    createRateLimiter({
      windowMs,
      max: resolvedMax,
      message,
      keyGenerator: (req) => {
        const bookingId = String(req.params?.id ?? '')
          .trim()
          .toLowerCase();

        return `${ipKeyGenerator(req.ip || '')}:${bookingId}`;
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
  bookingCreateRateLimitMax,
  bookingPaymentSessionRateLimitMax,
  bookingCancelRateLimitMax,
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

  const resolvedCreateMax =
    bookingCreateRateLimitMax ??
    (env.NODE_ENV === 'test' ? 1000 : env.BOOKING_CREATE_RATE_LIMIT_MAX);
  const createBookingIpLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: resolvedCreateMax,
    message: 'Bạn đặt vé quá nhanh, vui lòng thử lại sau.',
  });
  const createBookingOwnerLimiter = createOwnerRateLimiter({
    windowMs: 60 * 1000,
    max: resolvedCreateMax,
    message: 'Bạn đặt vé quá nhanh, vui lòng thử lại sau.',
  });

  const paymentSessionRateLimiters = createBookingIdActionRateLimiters({
    max: bookingPaymentSessionRateLimitMax,
    defaultMax: env.BOOKING_PAYMENT_SESSION_RATE_LIMIT_MAX,
    message: 'Bạn yêu cầu phiên thanh toán quá nhanh, vui lòng thử lại sau.',
  });

  const cancelRateLimiters = createBookingIdActionRateLimiters({
    max: bookingCancelRateLimitMax,
    defaultMax: env.BOOKING_CANCEL_RATE_LIMIT_MAX,
    message: 'Bạn gửi yêu cầu hủy vé quá nhanh, vui lòng thử lại sau.',
  });

  const lookupRateLimiters = createLookupRateLimiters(lookupRateLimitMax);

  // 1. Customer / Guest tạo Booking từ Hold (V22: rate limit theo IP trước xác thực và theo chủ sau xác thực).
  router.post(
    '/bookings',
    noStorePersonalData,
    createBookingIpLimiter,
    resolvedAuthenticateOrGuest,
    createBookingOwnerLimiter,
    validateBody(createBookingSchema),
    bookingIdempotency,
    controller.createBooking,
  );

  // 2. Customer / Guest tạo hoặc lấy lại Payment Session.
  router.post(
    '/bookings/:id/payment-sessions',
    noStorePersonalData,
    ...paymentSessionRateLimiters,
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
    ...cancelRateLimiters,
    validateParams(bookingIdParamsSchema),
    optionalCustomerActor,
    validateBody(cancelBookingRequestSchema.optional()),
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
    createRateLimiter({
      max: env.STAFF_CHECK_IN_RATE_LIMIT_MAX,
      keyGenerator: (req) => `staff:${req.user.id}`,
      message: 'Bạn soát vé quá nhanh, vui lòng thử lại sau.',
    }),
    validateBody(staffCheckInRequestSchema),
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

  const loadAdminBookingCinema = async (req, _res, next) => {
    try {
      const cinemaId = await bookingModel.findCinemaIdForBooking(req.validatedParams.id);
      if (!cinemaId) throw new AppError(404, 'BOOKING_NOT_FOUND', 'Không tìm thấy đơn đặt vé');
      req.adminBookingCinemaId = cinemaId;
      next();
    } catch (error) {
      next(error);
    }
  };

  const adminManagerRoles = authorize(ROLES.ADMIN, ROLES.MANAGER);

  router.get(
    '/admin/bookings',
    noStorePersonalData,
    authenticate,
    adminManagerRoles,
    validateQuery(adminBookingsQuerySchema),
    controller.listAdminBookings,
  );

  router.get(
    '/admin/bookings/:id',
    noStorePersonalData,
    authenticate,
    adminManagerRoles,
    validateParams(bookingIdParamsSchema),
    loadAdminBookingCinema,
    scopeToCinema((req) => req.adminBookingCinemaId),
    controller.getAdminBooking,
  );

  router.post(
    '/admin/bookings/:id/cancel',
    noStorePersonalData,
    authenticate,
    authorize(ROLES.ADMIN),
    validateParams(bookingIdParamsSchema),
    validateBody(adminCancelBookingRequestSchema),
    controller.adminCancelBooking,
  );

  return router;
}
