import { Router } from 'express';
import { buildServiceTokenVerifier } from '../../middlewares/serviceAuth.js';

export function createV1Router({ getPublicKeyPem, notificationApiController }) {
  const router = Router();

  router.post(
    '/notifications/send',
    buildServiceTokenVerifier({ getPublicKeyPem, requiredScope: 'mail:send' }),
    notificationApiController.sendNotification,
  );

  return router;
}
