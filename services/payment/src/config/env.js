import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { createEnvLoader } from '@cinema/shared/env';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../../.env'), quiet: true });
dotenv.config({ quiet: true });

const DEV_DEFAULTS = Object.freeze({
  PAYMENT_DATABASE_URL: 'postgresql://payment_user:payment_dev_pass@localhost:5432/cinema_payment',
  PAYMENT_API_KEY: 'dev_payment_api_key_at_least_32_chars_long_abcdef',
  PAYMENT_WEBHOOK_SECRET: 'dev_webhook_hmac_secret_at_least_32_chars_long_xyz',
});

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PAYMENT_PORT: z.coerce.number().int().min(1).max(65535).default(4001),
  PAYMENT_DATABASE_URL: z.string().min(1),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  PUBLIC_PAYMENT_URL: z.string().default('http://localhost:4001'),
  PAYMENT_API_KEY: z.string().min(16),
  CORE_API_INTERNAL_URL: z.string().default('http://localhost:4000'),
  PAYMENT_WEBHOOK_SECRET: z.string().min(16),
});

const parseEnv = createEnvLoader({
  serviceName: '@cinema/payment',
  schema: envSchema,
  devDefaults: DEV_DEFAULTS,
});

function isValidPort(value) {
  if (value === undefined || value === null || String(value).trim() === '') return false;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535;
}

export function loadEnv(rawEnv = process.env) {
  const hydratedEnv = isValidPort(rawEnv.PORT)
    ? { ...rawEnv, PAYMENT_PORT: rawEnv.PORT }
    : rawEnv;
  return parseEnv(hydratedEnv);
}

export const env = loadEnv();
