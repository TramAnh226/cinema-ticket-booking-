import crypto from 'node:crypto';
import express from 'express';
import helmet from 'helmet';
import pino from 'pino';
import pinoHttp from 'pino-http';
import { env } from './config/env.js';
import { createPaymentApiController } from './controllers/api/payment.controller.js';
import { createPayController } from './controllers/pay.controller.js';
import * as systemController from './controllers/system.controller.js';
import { createV1Router } from './routes/api/v1.routes.js';
import { createPayRouter } from './routes/pay.routes.js';
import { createPaymentService } from './services/payment.service.js';

export const logger = pino({ level: env.NODE_ENV === 'test' ? 'silent' : 'info' });

export function createPaymentApp({ paymentModel, fetchImpl = fetch, retryDelaysMs, now } = {}) {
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
  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          ...helmet.contentSecurityPolicy.getDefaultDirectives(),
          'form-action': [
            "'self'",
            ...new Set(
              env.CLIENT_ORIGIN.split(',')
                .map((origin) => {
                  try {
                    return new URL(origin.trim()).origin;
                  } catch {
                    return null;
                  }
                })
                .filter(Boolean),
            ),
          ],
          'upgrade-insecure-requests': env.NODE_ENV === 'production' ? [] : null,
        },
      },
    }),
  );
  app.use(express.json({ limit: '50kb' }));

  const paymentService = createPaymentService({ paymentModel, fetchImpl, logger, retryDelaysMs, now });
  app.locals.paymentService = paymentService;
  const paymentApiController = createPaymentApiController(paymentService);
  const payController = createPayController(paymentService);

  app.get('/health', systemController.getHealth);
  app.use('/', createPayRouter(payController));
  app.use('/api/v1', createV1Router(paymentApiController));

  app.use((err, req, res, _next) => {
    const status = err.status && Number.isInteger(err.status) ? err.status : 500;
    if (status >= 500) {
      logger.error({ err: err?.message }, 'Unhandled error in payment service');
    }
    res.status(status).json({
      error: {
        code: err.code || (status >= 500 ? 'INTERNAL_ERROR' : 'BAD_REQUEST'),
        message: status >= 500 ? 'Lỗi hệ thống thanh toán' : err.message,
        ...(err.details ? { details: err.details } : {}),
        requestId: req.id,
      },
    });
  });

  return app;
}
