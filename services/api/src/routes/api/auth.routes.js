import { Router } from 'express';
import {
  changePasswordSchema,
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  resendVerificationSchema,
  resetPasswordSchema,
  updateProfileSchema,
  verifyEmailSchema,
} from '@cinema/shared';
import { createAuthController } from '../../controllers/api/auth.controller.js';
import { authenticate as defaultAuthenticate } from '../../middlewares/auth.js';
import {
  createSensitiveAuthRateLimiter,
  noStorePersonalData,
  verifyCookieOrigin,
} from '../../middlewares/security.js';
import { validateBody } from '../../middlewares/validate.js';

export function createAuthRouter({
  authModel,
  notificationClient,
  authRateLimitMax,
  authenticate = defaultAuthenticate,
} = {}) {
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
    '/forgot-password',
    authRateLimiter,
    noStorePersonalData,
    validateBody(forgotPasswordSchema),
    authController.forgotPassword,
  );
  router.post(
    '/reset-password',
    authRateLimiter,
    noStorePersonalData,
    validateBody(resetPasswordSchema),
    authController.resetPassword,
  );
  router.post(
    '/change-password',
    authenticate,
    authRateLimiter,
    noStorePersonalData,
    validateBody(changePasswordSchema),
    authController.changePassword,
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
  router.patch(
    '/me',
    authenticate,
    noStorePersonalData,
    validateBody(updateProfileSchema),
    authController.updateMe,
  );

  return router;
}
