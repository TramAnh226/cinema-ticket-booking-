import { Router } from 'express';
import { createSeatHoldSchema, seatHoldIdParamsSchema } from '@cinema/shared';
import { env } from '../../config/env.js';
import { createSeatHoldController } from '../../controllers/api/seat-hold.controller.js';
import { createOwnerAuthMiddlewares, guestTokenMinRemaining } from '../../middlewares/auth.js';
import { AppError } from '../../middlewares/errorHandler.js';
import { idempotency } from '../../middlewares/idempotency.js';
import {
  createOwnerRateLimiter,
  createRateLimiter,
  createSeatPollingRateLimiter,
  noStorePersonalData,
} from '../../middlewares/security.js';
import { formatValidationDetails, validateParams } from '../../middlewares/validate.js';
import { createSeatHoldService } from '../../services/seat-hold.service.js';

function validateHoldBody(req, _res, next) {
  const parsed = createSeatHoldSchema.safeParse(req.body);
  if (parsed.success) {
    req.validatedBody = parsed.data;
    return next();
  }

  const { issues } = parsed.error;
  const details = formatValidationDetails(parsed.error);
  const isSeatList = (issue) => issue.path.length === 1 && issue.path[0] === 'seatIds';
  const limit = issues.find((issue) => isSeatList(issue) && issue.code === 'too_big');
  if (limit) return next(new AppError(422, 'SEAT_LIMIT_EXCEEDED', limit.message, details));

  if (issues.every((issue) => isSeatList(issue) && ['too_small', 'custom'].includes(issue.code))) {
    return next(new AppError(422, 'INVALID_SEAT_SELECTION', issues[0].message, details));
  }
  return next(new AppError(422, 'VALIDATION_ERROR', 'Dữ liệu đầu vào không hợp lệ', details));
}

export function createSeatHoldRouter({
  seatHoldService = createSeatHoldService(),
  guestSessionModel,
  idempotencyModel,
  seatHoldRateLimitMax = env.SEAT_HOLD_RATE_LIMIT_MAX,
  seatHoldReleaseRateLimitMax = env.SEAT_HOLD_RELEASE_RATE_LIMIT_MAX,
  seatHoldTransferRateLimitMax = env.SEAT_HOLD_TRANSFER_RATE_LIMIT_MAX,
  seatPollingRateLimitMax,
} = {}) {
  const router = Router();
  const controller = createSeatHoldController(seatHoldService);
  const { authenticateOrGuest, requireJwtAndGuestToken } = createOwnerAuthMiddlewares({
    guestSessionModel,
  });
  const validateId = validateParams(seatHoldIdParamsSchema);

  router.use(noStorePersonalData);
  router.post(
    '/',
    createRateLimiter({ max: seatHoldRateLimitMax }),
    authenticateOrGuest,
    createOwnerRateLimiter({ max: seatHoldRateLimitMax }),
    validateHoldBody,
    idempotency({ operation: 'POST /seat-holds', idempotencyModel }),
    // A valid guest may replay a previous result even with less than 10 minutes left.
    guestTokenMinRemaining(),
    controller.create,
  );
  router.delete(
    '/:id',
    createRateLimiter({ max: seatHoldReleaseRateLimitMax }),
    authenticateOrGuest,
    createOwnerRateLimiter({ max: seatHoldReleaseRateLimitMax }),
    validateId,
    controller.release,
  );
  router.get(
    '/active',
    createSeatPollingRateLimiter({ max: seatPollingRateLimitMax }),
    authenticateOrGuest,
    controller.getActive,
  );
  router.put(
    '/:id/owner',
    requireJwtAndGuestToken,
    createOwnerRateLimiter({
      max: seatHoldTransferRateLimitMax,
      message: 'Chuyển chủ lượt giữ ghế quá nhanh, vui lòng thử lại sau',
    }),
    validateId,
    controller.transferOwner,
  );

  return router;
}
