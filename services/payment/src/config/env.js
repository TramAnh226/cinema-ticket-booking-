import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PAYMENT_PORT: z.coerce.number().int().min(1).max(65535).default(4001),
  PAYMENT_DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://payment_user:payment_dev_pass@localhost:5432/cinema_payment'),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  PUBLIC_PAYMENT_URL: z.string().default('http://localhost:4001'),
  PAYMENT_API_KEY: z
    .string()
    .min(16)
    .default('dev_payment_api_key_at_least_32_chars_long_abcdef'),
  CORE_API_INTERNAL_URL: z.string().default('http://localhost:4000'),
  PAYMENT_WEBHOOK_SECRET: z
    .string()
    .min(16)
    .default('dev_webhook_hmac_secret_at_least_32_chars_long_xyz'),
});

export const env = envSchema.parse(process.env);
