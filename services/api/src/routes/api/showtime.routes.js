import { Router } from 'express';
import {
  showtimeDetailParamsSchema,
  showtimeListQuerySchema,
} from '@cinema/shared';

import { createShowtimeController } from '../../controllers/api/showtime.controller.js';
import { createShowtimeModel } from '../../models/showtime.model.js';
import {
  validateParams,
  validateQuery,
} from '../../middlewares/validate.js';

export function createShowtimeRouter(model = createShowtimeModel()) {
  const router = Router();
  const controller = createShowtimeController(model);

  router.get(
    '/showtimes',
    validateQuery(showtimeListQuerySchema),
    controller.listShowtimes,
  );

  router.get(
    '/showtimes/:id',
    validateParams(showtimeDetailParamsSchema),
    controller.getShowtimeById,
  );

  return router;
}