import crypto from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import pino from 'pino';
import pinoHttp from 'pino-http';
import { env } from './config/env.js';
import { buildServiceTokenVerifier } from './middlewares/serviceAuth.js';

export const logger = pino({ level: env.NODE_ENV === 'test' ? 'silent' : 'info' });

export function createNotificationApp({ getPublicKeyPem = () => env.SERVICE_TOKEN_PUBLIC_KEY_PEM } = {}) {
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

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: '@cinema/notification',
      timestamp: new Date().toISOString(),
    });
  });

  app.post(
    '/api/v1/notifications/send',
    buildServiceTokenVerifier({ getPublicKeyPem, requiredScope: 'mail:send' }),
    (req, res) => {
      res.status(202).json({
        accepted: true,
        message: 'Khung dịch vụ thông báo đã sẵn sàng (triển khai đầy đủ ở Tuần 2-3)',
        caller: req.serviceCaller,
        to: req.body?.to ?? null,
      });
    },
  );

  return app;
}
