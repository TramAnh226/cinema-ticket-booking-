import crypto from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import pino from 'pino';
import pinoHttp from 'pino-http';
import { env } from './config/env.js';
import { verifyApiKey } from './middlewares/apiKeyAuth.js';

export const logger = pino({ level: env.NODE_ENV === 'test' ? 'silent' : 'info' });

export function createPaymentApp() {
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
      service: '@cinema/payment',
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/v1/payments/sessions', verifyApiKey, (req, res) => {
    res.status(201).json({
      message: 'Khung dịch vụ thanh toán giả lập đã sẵn sàng (triển khai đầy đủ ở Tuần 2-3)',
      sessionId: crypto.randomUUID(),
      bookingRef: req.body?.bookingRef ?? null,
    });
  });

  return app;
}
