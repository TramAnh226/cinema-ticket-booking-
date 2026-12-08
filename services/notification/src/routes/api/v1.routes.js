import { Router } from 'express';
import * as notificationApiController from '../../controllers/api/notification.controller.js';
import { buildServiceTokenVerifier } from '../../middlewares/serviceAuth.js';

export function createV1Router({ getPublicKeyPem }) {
  const router = Router();

  router.post(
    '/notifications/send',
    buildServiceTokenVerifier({ getPublicKeyPem, requiredScope: 'mail:send' }),
    notificationApiController.sendNotification,
  );

  return router;
}
