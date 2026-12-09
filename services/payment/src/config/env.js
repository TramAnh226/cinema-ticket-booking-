import 'dotenv/config';
import { z } from 'zod';

const DEV_DEFAULTS = {
  PAYMENT_DATABASE_URL: 'postgresql://payment_user:payment_dev_pass@localhost:5432/cinema_payment',
  PAYMENT_API_KEY: 'dev_payment_api_key_at_least_32_chars_long_abcdef',
  PAYMENT_WEBHOOK_SECRET: 'dev_webhook_hmac_secret_at_least_32_chars_long_xyz',
};

const baseEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PAYMENT_PORT: z.coerce.number().int().min(1).max(65535).default(4001),
  PAYMENT_DATABASE_URL: z.string().min(1).optional(),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
  PUBLIC_PAYMENT_URL: z.string().default('http://localhost:4001'),
  PAYMENT_API_KEY: z.string().min(16).optional(),
  CORE_API_INTERNAL_URL: z.string().default('http://localhost:4000'),
  PAYMENT_WEBHOOK_SECRET: z.string().min(16).optional(),
});

export function loadEnv(rawEnv = process.env) {
  const isProd = rawEnv.NODE_ENV === 'production';
  const normalized = isProd
    ? rawEnv
    : {
        ...DEV_DEFAULTS,
        ...Object.fromEntries(Object.entries(rawEnv).filter(([, v]) => v !== undefined && v !== '')),
      };

  const schema = baseEnvSchema.superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production') {
      for (const key of ['PAYMENT_DATABASE_URL', 'PAYMENT_API_KEY', 'PAYMENT_WEBHOOK_SECRET']) {
        if (!data[key]) {
          ctx.addIssue({
            code: 'custom',
            path: [key],
            message: `${key} is required in production`,
          });
        }
      }
    }
  });

  return schema.parse(normalized);
}

export const env = loadEnv();
