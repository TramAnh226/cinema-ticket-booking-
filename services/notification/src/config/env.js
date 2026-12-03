import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  NOTIFICATION_PORT: z.coerce.number().int().min(1).max(65535).default(4002),
  NOTIFICATION_DATABASE_URL: z
    .string()
    .min(1)
    .default('postgresql://notification_user:notification_dev_pass@localhost:5432/cinema_notification'),
  SERVICE_TOKEN_PUBLIC_KEY_PEM: z.string().optional().default(''),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().int().default(1025),
  SMTP_SECURE: z
    .string()
    .optional()
    .transform((v) => v === 'true'),
  SMTP_FROM: z.string().default('Cinema Booking <no-reply@cinema.local>'),
});

export const env = envSchema.parse(process.env);
