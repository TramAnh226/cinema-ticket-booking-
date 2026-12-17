import express, { Router } from 'express';

export function createPayRouter(payController) {
  const router = Router();

  router.get('/pay/:sessionId', payController.showCheckoutPage);
  router.post(
    '/pay/:sessionId/simulate',
    express.urlencoded({ extended: false, limit: '10kb' }),
    payController.simulatePayment,
  );

  return router;
}
