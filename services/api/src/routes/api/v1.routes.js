import { Router } from 'express';
import * as systemController from '../../controllers/system.controller.js';
import { createAuthRouter } from './auth.routes.js';

export function createV1Router(options = {}) {
  const router = Router();

  router.get('/ping', systemController.ping);
  router.use(
    '/auth',
    createAuthRouter({
      authModel: options.authModel ?? options.authRepo,
      notificationClient: options.notificationClient,
      authRateLimitMax: options.authRateLimitMax,
    }),
  );

  return router;
}
