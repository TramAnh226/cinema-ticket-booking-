import { Router } from 'express';
import { seatStatusParamsSchema } from '@cinema/shared';
import { createSeatController } from '../../controllers/api/seat.controller.js';
import { createSeatModel } from '../../models/seat.model.js';
import { validateParams } from '../../middlewares/validate.js';

export function createSeatRouter(model = createSeatModel()) {
  const router = Router();
  const controller = createSeatController(model);

  router.get(
    '/showtimes/:showtimeId/seats',
    validateParams(seatStatusParamsSchema),
    controller.listSeatStatuses,
  );

  return router;
}
