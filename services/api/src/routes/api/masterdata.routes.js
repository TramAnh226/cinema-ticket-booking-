import { Router } from 'express';
import {
  catalogIdParamsSchema,
  cinemaListQuerySchema,
  comboListQuerySchema,
  createCinemaSchema,
  createComboSchema,
  createPricingRuleSchema,
  createScreenSchema,
  createSeatsSchema,
  screenListQuerySchema,
  updateCinemaSchema,
  updateComboSchema,
  updatePricingRuleSchema,
  updateScreenSchema,
  updateSeatSchema,
} from '@cinema/shared';
import { createMasterDataController } from '../../controllers/api/masterdata.controller.js';
import { createMasterDataModel } from '../../models/masterdata.model.js';
import { authenticate as defaultAuthenticate, authorize } from '../../middlewares/auth.js';
import { validateBody, validateParams, validateQuery } from '../../middlewares/validate.js';

export function createMasterDataRouter(
  model = createMasterDataModel(),
  { authenticate = defaultAuthenticate } = {},
) {
  const router = Router();
  const controller = createMasterDataController(model);

  router.get('/cinemas', validateQuery(cinemaListQuerySchema), controller.listCinemas);
  router.get('/cinemas/:id', validateParams(catalogIdParamsSchema), controller.getCinema);
  router.post(
    '/cinemas',
    authenticate,
    authorize('admin'),
    validateBody(createCinemaSchema),
    controller.createCinema,
  );
  router.patch(
    '/cinemas/:id',
    authenticate,
    authorize('admin'),
    validateParams(catalogIdParamsSchema),
    validateBody(updateCinemaSchema),
    controller.updateCinema,
  );
  router.delete(
    '/cinemas/:id',
    authenticate,
    authorize('admin'),
    validateParams(catalogIdParamsSchema),
    controller.deleteCinema,
  );

  router.get('/screens', validateQuery(screenListQuerySchema), controller.listScreens);
  router.get('/screens/:id', validateParams(catalogIdParamsSchema), controller.getScreen);
  router.post(
    '/screens',
    authenticate,
    authorize('admin'),
    validateBody(createScreenSchema),
    controller.createScreen,
  );
  router.patch(
    '/screens/:id',
    authenticate,
    authorize('admin'),
    validateParams(catalogIdParamsSchema),
    validateBody(updateScreenSchema),
    controller.updateScreen,
  );
  router.delete(
    '/screens/:id',
    authenticate,
    authorize('admin'),
    validateParams(catalogIdParamsSchema),
    controller.deleteScreen,
  );

  router.get('/screens/:id/seats', validateParams(catalogIdParamsSchema), controller.listSeats);
  router.post(
    '/screens/:id/seats',
    authenticate,
    authorize('admin'),
    validateParams(catalogIdParamsSchema),
    validateBody(createSeatsSchema),
    controller.createSeats,
  );
  router.patch(
    '/seats/:id',
    authenticate,
    authorize('admin'),
    validateParams(catalogIdParamsSchema),
    validateBody(updateSeatSchema),
    controller.updateSeat,
  );
  router.delete(
    '/seats/:id',
    authenticate,
    authorize('admin'),
    validateParams(catalogIdParamsSchema),
    controller.deleteSeat,
  );

  router.get('/pricing-rules', controller.listPricingRules);
  router.post(
    '/pricing-rules',
    authenticate,
    authorize('admin'),
    validateBody(createPricingRuleSchema),
    controller.createPricingRule,
  );
  router.patch(
    '/pricing-rules/:id',
    authenticate,
    authorize('admin'),
    validateParams(catalogIdParamsSchema),
    validateBody(updatePricingRuleSchema),
    controller.updatePricingRule,
  );
  router.delete(
    '/pricing-rules/:id',
    authenticate,
    authorize('admin'),
    validateParams(catalogIdParamsSchema),
    controller.deletePricingRule,
  );

  router.get('/combos', validateQuery(comboListQuerySchema), controller.listCombos);
  router.get('/combos/:id', validateParams(catalogIdParamsSchema), controller.getCombo);
  router.post(
    '/combos',
    authenticate,
    authorize('admin'),
    validateBody(createComboSchema),
    controller.createCombo,
  );
  router.patch(
    '/combos/:id',
    authenticate,
    authorize('admin'),
    validateParams(catalogIdParamsSchema),
    validateBody(updateComboSchema),
    controller.updateCombo,
  );
  router.delete(
    '/combos/:id',
    authenticate,
    authorize('admin'),
    validateParams(catalogIdParamsSchema),
    controller.deleteCombo,
  );

  return router;
}
