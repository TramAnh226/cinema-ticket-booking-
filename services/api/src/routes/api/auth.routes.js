import { Router } from 'express';
import {
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  verifyEmailSchema,
} from '@cinema/shared';
import { createAuthController } from '../../controllers/api/auth.controller.js';
import { authenticate } from '../../middlewares/auth.js';
import {
  createSensitiveAuthRateLimiter,
  noStorePersonalData,
  verifyCookieOrigin,
} from '../../middlewares/security.js';
import { validateBody } from '../../middlewares/validate.js';

export function createAuthRouter({ authModel, notificationClient, authRateLimitMax } = {}) {
  const router = Router();
  const authRateLimiter = createSensitiveAuthRateLimiter({ max: authRateLimitMax });
  const authController = createAuthController({ authModel, notificationClient });

  router.post(
    '/register',
    authRateLimiter,
    noStorePersonalData,
    validateBody(registerSchema),
    authController.register,
  );
  router.post(
    '/verify-email',
    authRateLimiter,
    noStorePersonalData,
    validateBody(verifyEmailSchema),
    authController.verifyEmail,
  );
  router.post(
    '/resend-verification',
    authRateLimiter,
    noStorePersonalData,
    validateBody(resendVerificationSchema),
    authController.resendVerification,
  );
  router.post(
    '/login',
    authRateLimiter,
    noStorePersonalData,
    validateBody(loginSchema),
    authController.login,
  );
  router.post(
    '/refresh',
    verifyCookieOrigin,
    authRateLimiter,
    noStorePersonalData,
    authController.refresh,
  );
  router.post('/logout', verifyCookieOrigin, noStorePersonalData, authController.logout);
  router.get('/me', authenticate, noStorePersonalData, authController.me);

  return router;
}
