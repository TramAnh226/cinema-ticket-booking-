import crypto from 'node:crypto';
import pino from 'pino';
import pinoHttp from 'pino-http';
import { env } from './env.js';

export function sanitizeLoggedUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.includes('q=')) {
    return rawUrl;
  }
  return rawUrl.replace(/([?&]q=)[^&]*/gi, '$1[REDACTED]');
}

export const logger = pino({
  level: env.NODE_ENV === 'test' ? 'silent' : 'info',
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'req.headers["x-api-key"]',
      'req.headers["x-guest-token"]',
      'req.query.q',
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
  serializers: {
    req(req) {
      const serialized = pino.stdSerializers.req(req);
      if (serialized?.url) {
        serialized.url = sanitizeLoggedUrl(serialized.url);
      }
      if (serialized?.query && Object.prototype.hasOwnProperty.call(serialized.query, 'q')) {
        delete serialized.query.q;
      }
      return serialized;
    },
  },
  genReqId(req, res) {
    const incoming = req.headers['x-request-id'];
    const id = typeof incoming === 'string' && incoming.trim() ? incoming : crypto.randomUUID();
    res.setHeader('x-request-id', id);
    return id;
  },
});
