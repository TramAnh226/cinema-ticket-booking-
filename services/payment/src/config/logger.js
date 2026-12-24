import pino from 'pino';
import { env } from './env.js';

export function createServiceLogger(destination, level = env.NODE_ENV === 'test' ? 'silent' : 'info') {
  return pino({
    level,
    redact: {
      paths: ['req.headers.authorization', 'req.headers["x-api-key"]', 'req.headers.cookie', 'res.headers["set-cookie"]'],
      remove: true,
    },
  }, destination);
}

export const logger = createServiceLogger();
