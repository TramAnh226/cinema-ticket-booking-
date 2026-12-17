import express, { Router } from 'express';
import { createWebhookController } from '../../controllers/api/webhook.controller.js';

export function createWebhookRouter({
  webhookModel,
  notificationClient,
  getWebhookSecret,
} = {}) {
  const router = Router();
  const controller = createWebhookController({
    webhookModel,
    notificationClient,
    getWebhookSecret,
  });

  router.post(
    '/payment',
    express.raw({ type: '*/*', limit: '100kb' }),
    controller.handlePaymentWebhook,
  );

  return router;
}
