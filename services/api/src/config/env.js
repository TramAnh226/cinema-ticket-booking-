import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../../.env'), quiet: true });
dotenv.config({ quiet: true });

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  CORE_DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://core_user:core_dev_pass@localhost:5432/cinema_core'),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  PUBLIC_API_URL: z.string().default('http://localhost:4000'),
  JWT_ACCESS_SECRET: z
    .string()
    .min(32, 'JWT_ACCESS_SECRET phải dài tối thiểu 32 ký tự')
    .default('dev_jwt_access_secret_must_be_at_least_32_bytes_long_12345'),
  JWT_ISSUER: z.string().default('cinema-core-api'),
  JWT_AUDIENCE: z.string().default('cinema-web-client'),
  ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
  COOKIE_SECURE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  PAYMENT_SERVICE_URL: z.string().default('http://localhost:4001'),
  PAYMENT_API_KEY: z
    .string()
    .min(16)
    .default('dev_payment_api_key_at_least_32_chars_long_abcdef'),
  PAYMENT_WEBHOOK_SECRET: z
    .string()
    .min(16)
    .default('dev_webhook_hmac_secret_at_least_32_chars_long_xyz'),
  NOTIFICATION_SERVICE_URL: z.string().default('http://localhost:4002'),
  SERVICE_TOKEN_PRIVATE_KEY_PEM: z.string().optional().default(''),
  BOOKING_PAYMENT_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(600),
  BOOKING_EXPIRY_BUFFER_SECONDS: z.coerce.number().int().min(0).max(600).default(60),
  BOOKING_EXPIRY_JOB_INTERVAL_MS: z.coerce.number().int().min(1000).max(300000).default(30000),
  BOOKING_CANCEL_MIN_MINUTES: z.coerce.number().int().min(0).max(1440).default(120),
});

export function loadEnv(rawEnv = process.env) {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    console.error('Invalid environment variables for @cinema/api:', parsed.error.flatten());
    throw new Error('Environment validation failed for @cinema/api');
  }
  return {
    ...parsed.data,
    allowedOrigins: parsed.data.CLIENT_ORIGIN.split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  };
}

export const env = loadEnv();
