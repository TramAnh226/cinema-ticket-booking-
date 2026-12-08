import crypto from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import pino from 'pino';
import pinoHttp from 'pino-http';
import { env } from './config/env.js';
import * as systemController from './controllers/system.controller.js';
import { createV1Router } from './routes/api/v1.routes.js';

export const logger = pino({ level: env.NODE_ENV === 'test' ? 'silent' : 'info' });

export function createNotificationApp({
  getPublicKeyPem = () => env.SERVICE_TOKEN_PUBLIC_KEY_PEM,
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

  app.get('/health', systemController.getHealth);
  app.use('/api/v1', createV1Router({ getPublicKeyPem }));

  return app;
}
