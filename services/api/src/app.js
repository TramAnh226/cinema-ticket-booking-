import './openapi/extendZod.js';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { httpLogger } from './config/logger.js';
import { checkDbHealth } from './db/knex.js';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';
import {
  buildCorsMiddleware,
  buildHelmetMiddleware,
  globalRateLimiter,
  sensitiveAuthRateLimiter,
  verifyCookieOrigin,
} from './middlewares/security.js';
import { buildOpenApiDocument } from './openapi/spec.js';
import shareRoutes from './routes/share.routes.js';

export function createApp() {
  const app = express();
  const openApiDoc = buildOpenApiDocument();

  app.disable('x-powered-by');
  app.use(httpLogger);
  app.use(buildHelmetMiddleware());
  app.use(buildCorsMiddleware());
  app.use(compression());
  app.use(express.json({ limit: '100kb' }));
  app.use(cookieParser());
  app.use(globalRateLimiter);

  app.get('/health', async (req, res) => {
    const checkDb = req.query.db === 'true';
    const dbHealthy = checkDb ? await checkDbHealth() : null;
    const status = checkDb && !dbHealthy ? 'degraded' : 'ok';
    res.status(status === 'ok' ? 200 : 503).json({
      status,
      service: '@cinema/api',
      ...(checkDb ? { database: dbHealthy ? 'up' : 'down' } : {}),
      timestamp: new Date().toISOString(),
    });
  });

  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openApiDoc));
  app.get('/openapi.json', (_req, res) => {
    res.json(openApiDoc);
  });

  // SSR share route (mục 1, 2.3 & 4.1)
  app.use('/share', shareRoutes);

  // Skeleton v1 endpoints để nhóm mở rộng từ Tuần 1-2
  const v1 = express.Router();
  v1.get('/ping', (_req, res) => {
    res.json({ ok: true, version: 'v1' });
  });
  v1.post('/auth/refresh', verifyCookieOrigin, sensitiveAuthRateLimiter, (_req, res) => {
    res.status(501).json({
      error: { code: 'NOT_IMPLEMENTED', message: 'Endpoint sẽ được triển khai ở Giai đoạn 1' },
    });
  });
  app.use('/api/v1', v1);

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
