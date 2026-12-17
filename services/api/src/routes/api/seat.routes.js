import { Router } from 'express';
import { seatStatusParamsSchema } from '@cinema/shared';
import { createSeatController } from '../../controllers/api/seat.controller.js';
import { createSeatPollingRateLimiter } from '../../middlewares/security.js';
import { createSeatModel } from '../../models/seat.model.js';
import { validateParams } from '../../middlewares/validate.js';

export function createSeatRouter(model = createSeatModel(), { seatPollingRateLimitMax } = {}) {
  const router = Router();
  const controller = createSeatController(model);
  const seatPollingRateLimiter = createSeatPollingRateLimiter({ max: seatPollingRateLimitMax });

  router.get(
    '/showtimes/:showtimeId/seats',
    seatPollingRateLimiter,
    validateParams(seatStatusParamsSchema),
    controller.listSeatStatuses,
  );

  return router;
}
