import { Router } from 'express';
import {
  adminAssignCinemasSchema,
  adminCreateUserSchema,
  adminUpdateUserSchema,
  adminUserIdParamsSchema,
  adminUsersQuerySchema,
  ROLES,
} from '@cinema/shared';
import { createAdminUsersController } from '../../controllers/api/adminUsers.controller.js';
import { authenticate as defaultAuthenticate, authorize } from '../../middlewares/auth.js';
import { noStorePersonalData } from '../../middlewares/security.js';
import { validateBody, validateParams, validateQuery } from '../../middlewares/validate.js';

export function createAdminUsersRouter({
  adminUsersModel,
  authenticate = defaultAuthenticate,
} = {}) {
  const router = Router();
  const controller = createAdminUsersController({ adminUsersModel });

  router.use(authenticate, authorize(ROLES.ADMIN), noStorePersonalData);

  router.get('/', validateQuery(adminUsersQuerySchema), controller.listUsers);
  router.post('/', validateBody(adminCreateUserSchema), controller.createUser);
  router.get('/:id', validateParams(adminUserIdParamsSchema), controller.getUser);
  router.patch(
    '/:id',
    validateParams(adminUserIdParamsSchema),
    validateBody(adminUpdateUserSchema),
    controller.updateUser,
  );
  router.put(
    '/:id/cinemas',
    validateParams(adminUserIdParamsSchema),
    validateBody(adminAssignCinemasSchema),
    controller.assignCinemas,
  );

  return router;
}
