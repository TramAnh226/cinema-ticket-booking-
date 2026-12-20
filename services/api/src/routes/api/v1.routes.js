import { Router } from 'express';
import * as systemController from '../../controllers/system.controller.js';
import { createAuthRouter } from './auth.routes.js';
import { createCatalogRouter } from './catalog.routes.js';
import { createGuestSessionRouter } from './guestSession.routes.js';
import { createShowtimeRouter } from './showtime.routes.js';
import { createSeatRouter } from './seat.routes.js';
import { createMasterDataRouter } from './masterdata.routes.js';

export function createV1Router(options = {}) {
  const router = Router();

  router.get('/ping', systemController.ping);
  router.use(createCatalogRouter(options.catalogModel, options.posterStorage));
  router.use(createShowtimeRouter(options.showtimeModel));
  router.use(
    createSeatRouter(options.seatModel, {
      seatPollingRateLimitMax: options.seatPollingRateLimitMax,
    }),
  );
  router.use(createMasterDataRouter(options.masterDataModel));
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
