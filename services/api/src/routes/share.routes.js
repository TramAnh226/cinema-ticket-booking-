import { Router } from 'express';
import { catalogSlugParamsSchema } from '@cinema/shared';
import { createShareController } from '../controllers/share.controller.js';
import { createCatalogModel } from '../models/catalog.model.js';
import { createShowtimeModel } from '../models/showtime.model.js';
import { validateParams } from '../middlewares/validate.js';

export function createShareRouter({
  catalogModel = createCatalogModel(),
  showtimeModel = createShowtimeModel(),
} = {}) {
  const router = Router();
  const controller = createShareController({ catalogModel, showtimeModel });
  router.get('/movies/:slug', validateParams(catalogSlugParamsSchema), controller.showMovieShare);
  return router;
}
