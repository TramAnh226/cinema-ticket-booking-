import { Router } from 'express';
import * as systemController from '../../controllers/system.controller.js';
import { createAuthRouter } from './auth.routes.js';
import { createCatalogRouter } from './catalog.routes.js';
import { createGuestSessionRouter } from './guestSession.routes.js';
import { createShowtimeRouter } from './showtime.routes.js';
import { createSeatRouter } from './seat.routes.js';
import { createMasterDataRouter } from './masterdata.routes.js';
import { createBookingRouter } from './booking.routes.js';

export function createV1Router(options = {}) {
  const router = Router();

  router.get('/ping', systemController.ping);
  router.use(createCatalogRouter(options.catalogModel));
  router.use(createShowtimeRouter(options.showtimeModel));
  router.use(
    createSeatRouter(options.seatModel, {
      seatPollingRateLimitMax: options.seatPollingRateLimitMax,
    }),
  );
  router.use(createMasterDataRouter(options.masterDataModel));
  router.use(
    createBookingRouter({
      bookingModel: options.bookingModel,
      paymentClient: options.paymentClient,
      notificationClient: options.notificationClient,
      guestSessionModel: options.guestSessionModel,
      authenticateOrGuest: options.authenticateOrGuest,
      optionalCustomerActor: options.optionalCustomerActor,
      idempotencyModel: options.idempotencyModel,
      lookupRateLimitMax: options.lookupRateLimitMax,
    }),
  );
  router.use(
    '/auth',
    createAuthRouter({
      authModel: options.authModel ?? options.authRepo,
      notificationClient: options.notificationClient,
      authRateLimitMax: options.authRateLimitMax,
    }),
  );
  router.use(
    '/guest-sessions',
    createGuestSessionRouter({
      guestSessionModel: options.guestSessionModel,
      guestSessionRateLimitMax: options.guestSessionRateLimitMax,
      ttlSeconds: options.guestTokenTtlSeconds,
    }),
  );

  return router;
}
