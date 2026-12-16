import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { createEnvLoader } from '@cinema/shared/env';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../../.env'), quiet: true });
dotenv.config({ quiet: true });

const DEV_DEFAULTS = Object.freeze({
  NOTIFICATION_DATABASE_URL:
    'postgresql://notification_user:notification_dev_pass@localhost:5432/cinema_notification',
});

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  NOTIFICATION_PORT: z.coerce.number().int().min(1).max(65535).default(4002),
  NOTIFICATION_DATABASE_URL: z.string().min(1),
  SERVICE_TOKEN_PUBLIC_KEY_PEM: z.string().optional().default(''),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().int().default(1025),
  SMTP_SECURE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  SMTP_FROM: z.string().default('Cinema Booking <no-reply@cinema.local>'),
});

export const loadEnv = createEnvLoader({
  serviceName: '@cinema/notification',
  schema: envSchema,
  devDefaults: DEV_DEFAULTS,
});

export const env = loadEnv();
