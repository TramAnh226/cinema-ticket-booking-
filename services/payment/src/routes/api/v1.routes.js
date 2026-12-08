import { Router } from 'express';
import * as paymentApiController from '../../controllers/api/payment.controller.js';
import { verifyApiKey } from '../../middlewares/apiKeyAuth.js';

const router = Router();

router.post('/payments/sessions', verifyApiKey, paymentApiController.createSession);

export default router;
