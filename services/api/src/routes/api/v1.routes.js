import { Router } from 'express';
import * as authApiController from '../../controllers/api/auth.controller.js';
import * as systemController from '../../controllers/system.controller.js';
import { sensitiveAuthRateLimiter, verifyCookieOrigin } from '../../middlewares/security.js';

const router = Router();

// Skeleton v1 endpoints để nhóm mở rộng từ Tuần 1-2
router.get('/ping', systemController.ping);
router.post(
  '/auth/refresh',
  verifyCookieOrigin,
  sensitiveAuthRateLimiter,
  authApiController.refresh,
);

export default router;
