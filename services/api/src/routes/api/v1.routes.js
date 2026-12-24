import { Router } from 'express';
import { env } from '../../config/env.js';
import * as systemController from '../../controllers/system.controller.js';
import { createAuthenticate, createOwnerAuthMiddlewares } from '../../middlewares/auth.js';
import { createOptionalCustomerActor } from '../../middlewares/bookingAuth.js';
import { createKnexAuthModel } from '../../models/auth.model.js';
import { createAdminUsersRouter } from './adminUsers.routes.js';
import { createAuthRouter } from './auth.routes.js';
import { createCatalogRouter } from './catalog.routes.js';
import { createGuestSessionRouter } from './guestSession.routes.js';
import { createShowtimeRouter } from './showtime.routes.js';
import { createSeatHoldRouter } from './seat-hold.routes.js';
import { createSeatRouter } from './seat.routes.js';
import { createMasterDataRouter } from './masterdata.routes.js';
import { createBookingRouter } from './booking.routes.js';
import { createWebhookRouter } from './webhook.routes.js';
import { createAnalyticsRouter } from './analytics.routes.js';

export function createV1Router(options = {}) {
  const router = Router();
  const authModel =
    options.authModel ??
    options.authRepo ??
    (env.NODE_ENV !== 'test' ? createKnexAuthModel() : null);
  const authenticate = options.authenticate ?? createAuthenticate({ authModel });
  const ownerAuth = createOwnerAuthMiddlewares({
    guestSessionModel: options.guestSessionModel,
    authModel,
  });
  const authenticateOrGuest = options.authenticateOrGuest ?? ownerAuth.authenticateOrGuest;
  const optionalCustomerActor =
    options.optionalCustomerActor ?? createOptionalCustomerActor({ authModel });

  router.get('/ping', systemController.ping);
  router.use(
    createCatalogRouter(options.catalogModel, { authenticate, posterStorage: options.posterStorage }),
  );
  router.use(createShowtimeRouter(options.showtimeModel, { authenticate }));
  router.use(createAnalyticsRouter({ analyticsModel: options.analyticsModel, authenticate }));
  router.use(
    createSeatRouter(options.seatModel, {
      seatPollingRateLimitMax: options.seatPollingRateLimitMax,
    }),
  );
  router.use('/seat-holds', createSeatHoldRouter({ ...options, ownerAuth }));
  router.use(createMasterDataRouter(options.masterDataModel, { authenticate }));
  router.use(
    createBookingRouter({
      bookingModel: options.bookingModel,
      paymentClient: options.paymentClient,
      notificationClient: options.notificationClient,
      guestSessionModel: options.guestSessionModel,
      authenticate,
      authenticateOrGuest,
      optionalCustomerActor,
      idempotencyModel: options.idempotencyModel,
      lookupRateLimitMax: options.lookupRateLimitMax,
      bookingCreateRateLimitMax: options.bookingCreateRateLimitMax,
      bookingPaymentSessionRateLimitMax: options.bookingPaymentSessionRateLimitMax,
      bookingCancelRateLimitMax: options.bookingCancelRateLimitMax,
    }),
  );
  router.use(
    '/auth',
    createAuthRouter({
      authModel: options.authModel ?? options.authRepo,
      notificationClient: options.notificationClient,
      authRateLimitMax: options.authRateLimitMax,
      authenticate,
    }),
  );
  router.use(
    '/admin/users',
    createAdminUsersRouter({
      adminUsersModel: options.adminUsersModel,
      authenticate,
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
  router.use(
    '/webhooks',
    createWebhookRouter({
      webhookModel: options.webhookModel,
      notificationClient: options.notificationClient,
      getWebhookSecret: options.getWebhookSecret,
    }),
  );

  return router;
}
