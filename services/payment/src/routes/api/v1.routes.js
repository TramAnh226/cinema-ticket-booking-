import { Router } from 'express';
import { verifyApiKey } from '../../middlewares/apiKeyAuth.js';

export function createV1Router(paymentApiController) {
  const router = Router();

  router.post('/payments/sessions', verifyApiKey, paymentApiController.createSession);

  return router;
}
