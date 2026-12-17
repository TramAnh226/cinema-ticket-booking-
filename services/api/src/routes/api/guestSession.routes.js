import { Router } from 'express';
import { createGuestSessionController } from '../../controllers/api/guestSession.controller.js';
import {
  createGuestSessionRateLimiter,
  noStorePersonalData,
} from '../../middlewares/security.js';

export function createGuestSessionRouter({
  guestSessionModel,
  guestSessionRateLimitMax,
  ttlSeconds,
} = {}) {
  const router = Router();
  const limiter = createGuestSessionRateLimiter({ max: guestSessionRateLimitMax });
  const controller = createGuestSessionController({ guestSessionModel, ttlSeconds });

  router.post('/', limiter, noStorePersonalData, controller.createGuestSession);

  return router;
}
