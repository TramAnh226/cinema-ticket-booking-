import { Router } from 'express';
import {
  catalogIdParamsSchema,
  catalogSlugParamsSchema,
  genreListQuerySchema,
  movieListQuerySchema,
  movieSuggestQuerySchema,
  createGenreSchema,
  updateGenreSchema,
  createMovieSchema,
  updateMovieSchema,
} from '@cinema/shared';
import { createCatalogController } from '../../controllers/api/catalog.controller.js';
import { createCatalogModel } from '../../models/catalog.model.js';
import { validateBody, validateParams, validateQuery } from '../../middlewares/validate.js';
import { authenticate as defaultAuthenticate, authorize } from '../../middlewares/auth.js';

export function createCatalogRouter(
  model = createCatalogModel(),
  { authenticate = defaultAuthenticate } = {},
) {
  const router = Router();
  const controller = createCatalogController(model);
  router.get('/genres', validateQuery(genreListQuerySchema), controller.listGenres);
  router.get('/genres/:id', validateParams(catalogIdParamsSchema), controller.getGenre);
  router.get('/movies', validateQuery(movieListQuerySchema), controller.listMovies);
  router.get('/movies/suggest', validateQuery(movieSuggestQuerySchema), controller.suggestMovies);
  router.get(
    '/movies/by-slug/:slug',
    validateParams(catalogSlugParamsSchema),
    controller.getMovieBySlug,
  );
  router.get('/movies/:id', validateParams(catalogIdParamsSchema), controller.getMovie);
  router.post(
    '/genres',
    authenticate,
    authorize('admin'),
    validateBody(createGenreSchema),
    controller.createGenre,
  );
  router.patch(
    '/genres/:id',
    authenticate,
    authorize('admin'),
    validateParams(catalogIdParamsSchema),
    validateBody(updateGenreSchema),
    controller.updateGenre,
  );
  router.delete(
    '/genres/:id',
    authenticate,
    authorize('admin'),
    validateParams(catalogIdParamsSchema),
    controller.deleteGenre,
  );
  router.post(
    '/movies',
    authenticate,
    authorize('admin'),
    validateBody(createMovieSchema),
    controller.createMovie,
  );
  router.patch(
    '/movies/:id',
    authenticate,
    authorize('admin'),
    validateParams(catalogIdParamsSchema),
    validateBody(updateMovieSchema),
    controller.updateMovie,
  );
  router.delete(
    '/movies/:id',
    authenticate,
    authorize('admin'),
    validateParams(catalogIdParamsSchema),
    controller.deleteMovie,
  );
  return router;
}
