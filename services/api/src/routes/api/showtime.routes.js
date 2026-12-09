import { Router } from 'express';
import { showtimeListQuerySchema } from '@cinema/shared';
import { createShowtimeController } from '../../controllers/api/showtime.controller.js';
import { createShowtimeModel } from '../../models/showtime.model.js';
import { validateQuery } from '../../middlewares/validate.js';

export function createShowtimeRouter(model = createShowtimeModel()) {
  const router = Router();
  const controller = createShowtimeController(model);

  router.get(
    '/showtimes',
    validateQuery(showtimeListQuerySchema),
    controller.listShowtimes,
  );

  return router;
}
