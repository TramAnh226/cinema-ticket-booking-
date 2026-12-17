import crypto from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import pino from 'pino';
import pinoHttp from 'pino-http';
import { env } from './config/env.js';
import { createNotificationApiController } from './controllers/api/notification.controller.js';
import * as systemController from './controllers/system.controller.js';
import { createV1Router } from './routes/api/v1.routes.js';
import { createNotificationService } from './services/notification.service.js';

export const logger = pino({ level: env.NODE_ENV === 'test' ? 'silent' : 'info' });

export function createNotificationApp({
  getPublicKeyPem = () => env.SERVICE_TOKEN_PUBLIC_KEY_PEM,
  emailLogModel,
  mailer,
} = {}) {
  const app = express();
  app.disable('x-powered-by');

  app.use(
    pinoHttp({
      logger,
      genReqId(req, res) {
        const id = req.headers['x-request-id'] || crypto.randomUUID();
        res.setHeader('x-request-id', id);
        return id;
      },
    }),
  );
  app.use(helmet());
  app.use(express.json({ limit: '50kb' }));

  const notificationService = createNotificationService({ emailLogModel, mailer, logger });
  const notificationApiController = createNotificationApiController(notificationService);

  app.get('/health', systemController.getHealth);
  app.use('/api/v1', createV1Router({ getPublicKeyPem, notificationApiController }));

  app.use((err, req, res, _next) => {
    const status = err.status && Number.isInteger(err.status) ? err.status : 500;
    if (status >= 500) {
      logger.error({ err: err?.message }, 'Unhandled error in notification service');
    }
    res.status(status).json({
      error: {
        code: err.code || (status >= 500 ? 'INTERNAL_ERROR' : 'BAD_REQUEST'),
        message: status >= 500 ? 'Lỗi hệ thống thông báo' : err.message,
        ...(err.details ? { details: err.details } : {}),
        requestId: req.id,
      },
    });
  });

  return app;
}
