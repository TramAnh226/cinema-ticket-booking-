import dotenv from 'dotenv';
import { createPublicKey } from 'node:crypto';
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

function validateProductionKey(data, ctx) {
  if (data.NODE_ENV !== 'production') return;
  try {
    const pem = data.SERVICE_TOKEN_PUBLIC_KEY_PEM.replace(/\\n/g, '\n').trim();
    if (!pem.startsWith('-----BEGIN PUBLIC KEY-----') ||
        createPublicKey(pem).asymmetricKeyType !== 'ed25519') throw new Error('Invalid public key');
  } catch {
    ctx.addIssue({
      code: 'custom',
      path: ['SERVICE_TOKEN_PUBLIC_KEY_PEM'],
      message: 'Production requires a valid Ed25519 SPKI public key',
    });
  }
}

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
  SMTP_USER: z.string().optional().default(''),
  SMTP_PASS: z.string().optional().default(''),
  BREVO_API_KEY: z.string().optional().default('').transform((v) => v.trim()),
  BREVO_API_TIMEOUT_MS: z.preprocess(
    (value) => (value === undefined || value === null || String(value).trim() === '' ? undefined : value),
    z.coerce.number().int().positive().default(8000),
  ),
  EMAIL_WEBHOOK_URL: z
    .string()
    .optional()
    .default('')
    .transform((v) => v.trim())
    .refine(
      (value) => {
        if (!value) return true;
        try {
          const parsed = new URL(value);
          return parsed.protocol === 'https:' || parsed.protocol === 'http:';
        } catch {
          return false;
        }
      },
      'EMAIL_WEBHOOK_URL phải là URL http:// hoặc https:// hợp lệ',
    ),
  EMAIL_WEBHOOK_SECRET: z.string().optional().default('').transform((v) => v.trim()),
  EMAIL_WEBHOOK_TIMEOUT_MS: z.preprocess(
    (value) => (value === undefined || value === null || String(value).trim() === '' ? undefined : value),
    z.coerce.number().int().positive().default(8000),
  ),
}).refine((data) => Boolean(data.SMTP_USER) === Boolean(data.SMTP_PASS), {
  message: 'SMTP_USER và SMTP_PASS phải được cấu hình cùng nhau',
  path: ['SMTP_USER'],
}).superRefine(validateProductionKey);

const parseEnv = createEnvLoader({
  serviceName: '@cinema/notification',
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
    ? { ...rawEnv, NOTIFICATION_PORT: rawEnv.PORT }
    : rawEnv;
  return parseEnv(hydratedEnv);
}

export const env = loadEnv();
