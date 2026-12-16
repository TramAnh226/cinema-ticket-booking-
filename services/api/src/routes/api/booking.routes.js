import { Router } from 'express';
import {
  bookingIdParamsSchema,
  createBookingPaymentSessionSchema,
  createBookingSchema,
} from '@cinema/shared';
import { env } from '../../config/env.js';
import { createBookingController } from '../../controllers/api/booking.controller.js';
import {
  createAuthenticateOrGuest,
  createIdempotencyMiddleware,
  createOptionalCustomerActor,
  validateBody422,
} from '../../middlewares/bookingAuth.js';
import { noStorePersonalData } from '../../middlewares/security.js';
import { validateParams } from '../../middlewares/validate.js';
import { createBookingModel } from '../../models/booking.model.js';
import { defaultPaymentClient } from '../../services/payment.client.js';

export function createBookingRouter({
  bookingModel = createBookingModel(undefined, {
    paymentTtlSeconds: env.BOOKING_PAYMENT_TTL_SECONDS,
    expiryBufferSeconds: env.BOOKING_EXPIRY_BUFFER_SECONDS,
  }),
  paymentClient = defaultPaymentClient,
  authenticateOrGuest = createAuthenticateOrGuest(),
  optionalCustomerActor = createOptionalCustomerActor(),
  idempotencyStore,
} = {}) {
  const router = Router();
  const controller = createBookingController({ bookingModel, paymentClient });
  const bookingIdempotency = createIdempotencyMiddleware({
    operation: 'POST /api/v1/bookings',
    store: idempotencyStore,
  });

  router.post(
    '/bookings',
    noStorePersonalData,
    authenticateOrGuest,
    validateBody422(createBookingSchema),
    bookingIdempotency,
    controller.createBooking,
  );

  router.post(
    '/bookings/:id/payment-sessions',
    noStorePersonalData,
    validateParams(bookingIdParamsSchema),
    optionalCustomerActor,
    validateBody422(createBookingPaymentSessionSchema),
    controller.createPaymentSession,
  );

  return router;
}
