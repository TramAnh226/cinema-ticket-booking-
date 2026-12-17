import { Router } from 'express';
import { createShareController } from '../controllers/share.controller.js';
import { createCatalogModel } from '../models/catalog.model.js';
import { createShowtimeModel } from '../models/showtime.model.js';

export function createShareRouter({
  catalogModel = createCatalogModel(),
  showtimeModel = createShowtimeModel(),
} = {}) {
  const router = Router();
  const controller = createShareController({ catalogModel, showtimeModel });
  router.get('/movies/:slug', controller.showMovieShare);
  return router;
}
