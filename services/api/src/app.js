import './openapi/extendZod.js';
import compression from 'compression';
import cookieParser from 'cookie-parser';
import express from 'express';
import swaggerUi from 'swagger-ui-express';
import { env } from './config/env.js';
import { httpLogger } from './config/logger.js';
import * as systemController from './controllers/system.controller.js';
import { errorHandler, notFoundHandler } from './middlewares/errorHandler.js';
import { defaultJsonBody } from './middlewares/jsonBody.js';
import {
  buildCorsMiddleware,
  buildHelmetMiddleware,
  globalRateLimiter,
} from './middlewares/security.js';
import { buildOpenApiDocument } from './openapi/spec.js';
import { createV1Router } from './routes/api/v1.routes.js';
import { createShareRouter } from './routes/share.routes.js';

export function createApp(options = {}) {
  const app = express();
  const openApiDoc = buildOpenApiDocument();

  app.disable('x-powered-by');

  // Trust proxy configuration
  app.set('trust proxy', env.TRUST_PROXY);

  app.use(httpLogger);
  app.use(buildHelmetMiddleware());
  app.use(buildCorsMiddleware());
  app.use(compression());
  app.use(defaultJsonBody());
  app.use(cookieParser());
  app.use(globalRateLimiter);

  app.get('/health', systemController.getHealth);
  app.use('/api-docs', swaggerUi.serve, swaggerUi.setup(openApiDoc));
  app.get('/openapi.json', systemController.createOpenApiHandler(openApiDoc));

  // SSR share route (mục 1, 2.3 & 4.1)
  app.use(
    '/share',
    createShareRouter({
      catalogModel: options.catalogModel,
      showtimeModel: options.showtimeModel,
    }),
  );

  // RESTful API v1
  app.use('/api/v1', createV1Router(options));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
