import { Router } from 'express';
import { z } from 'zod';
import { createAnalyticsController } from '../../controllers/api/analytics.controller.js';
import { createAnalyticsModel } from '../../models/analytics.model.js';
import { authenticate as defaultAuthenticate, authorize } from '../../middlewares/auth.js';
import { noStorePersonalData } from '../../middlewares/security.js';
import { validateQuery } from '../../middlewares/validate.js';

const dashboardQuerySchema = z.object({
  from: z.iso.datetime({ offset: true }),
  to: z.iso.datetime({ offset: true }),
}).strict();

export function createAnalyticsRouter({
  analyticsModel = createAnalyticsModel(),
  authenticate = defaultAuthenticate,
} = {}) {
  const router = Router();
  const controller = createAnalyticsController({ analyticsModel });
  router.get(
    '/admin/analytics/dashboard',
    authenticate,
    authorize('admin', 'manager'),
    noStorePersonalData,
    validateQuery(dashboardQuerySchema),
    controller.dashboard,
  );
  return router;
}
