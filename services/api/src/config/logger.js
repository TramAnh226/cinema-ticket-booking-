import crypto from 'node:crypto';
import pino from 'pino';
import pinoHttp from 'pino-http';
import { env } from './env.js';

export const logger = pino({
  level: env.NODE_ENV === 'test' ? 'silent' : 'info',
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.headers["x-api-key"]',
      'req.headers["x-guest-token"]',
      '*.password',
      '*.passwordHash',
      '*.token',
      '*.refreshToken',
      '*.guestToken',
    ],
    remove: true,
  },
});

export const httpLogger = pinoHttp({
  logger,
  genReqId(req, res) {
    const incoming = req.headers['x-request-id'];
    const id = typeof incoming === 'string' && incoming.trim() ? incoming : crypto.randomUUID();
    res.setHeader('x-request-id', id);
    return id;
  },
});
