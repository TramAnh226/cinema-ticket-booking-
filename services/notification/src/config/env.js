import 'dotenv/config';
import { z } from 'zod';

const DEV_DEFAULTS = {
  NOTIFICATION_DATABASE_URL:
    'postgresql://notification_user:notification_dev_pass@localhost:5432/cinema_notification',
};

const baseEnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  NOTIFICATION_PORT: z.coerce.number().int().min(1).max(65535).default(4002),
  NOTIFICATION_DATABASE_URL: z.string().min(1).optional(),
  SERVICE_TOKEN_PUBLIC_KEY_PEM: z.string().optional().default(''),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().int().default(1025),
  SMTP_SECURE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  SMTP_FROM: z.string().default('Cinema Booking <no-reply@cinema.local>'),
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
    if (data.NODE_ENV === 'production' && !data.NOTIFICATION_DATABASE_URL) {
      ctx.addIssue({
        code: 'custom',
        path: ['NOTIFICATION_DATABASE_URL'],
        message: 'NOTIFICATION_DATABASE_URL is required in production',
      });
    }
  });

  return schema.parse(normalized);
}

export const env = loadEnv();
