import { Router } from 'express';
import {
  createShowtimeSchema,
  manageShowtimeListQuerySchema,
  ROLES,
  showtimeDetailParamsSchema,
  showtimeListQuerySchema,
  updateShowtimeSchema,
  updateShowtimeStatusSchema,
} from '@cinema/shared';

import { createShowtimeController } from '../../controllers/api/showtime.controller.js';
import { authenticate as defaultAuthenticate, authorize } from '../../middlewares/auth.js';
import { createShowtimeModel } from '../../models/showtime.model.js';
import {
  validateBody,
  validateParams,
  validateQuery,
} from '../../middlewares/validate.js';

export function createShowtimeRouter(
  model = createShowtimeModel(),
  { authenticate = defaultAuthenticate } = {},
) {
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

  router.get(
    '/admin/showtimes',
    authenticate,
    authorize(ROLES.ADMIN, ROLES.MANAGER),
    validateQuery(manageShowtimeListQuerySchema),
    controller.listAdminShowtimes,
  );

  router.post(
    '/showtimes',
    authenticate,
    authorize(ROLES.ADMIN, ROLES.MANAGER),
    validateBody(createShowtimeSchema),
    controller.createShowtime,
  );

  router.patch(
    '/showtimes/:id',
    authenticate,
    authorize(ROLES.ADMIN, ROLES.MANAGER),
    validateParams(showtimeDetailParamsSchema),
    validateBody(updateShowtimeSchema),
    controller.updateShowtime,
  );

  router.patch(
    '/showtimes/:id/status',
    authenticate,
    authorize(ROLES.ADMIN, ROLES.MANAGER),
    validateParams(showtimeDetailParamsSchema),
    validateBody(updateShowtimeStatusSchema),
    controller.updateShowtimeStatus,
  );

  return router;
}
