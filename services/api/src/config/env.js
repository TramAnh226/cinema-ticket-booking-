import dotenv from 'dotenv';
import { createPrivateKey } from 'node:crypto';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { POSTER_CLOUD_NAME } from '@cinema/shared/constants';
import { z } from 'zod';
import { createEnvLoader } from '@cinema/shared/env';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../../../../.env'), quiet: true });
dotenv.config({ quiet: true });

const DEV_DEFAULTS = Object.freeze({
  CORE_DATABASE_URL: 'postgresql://core_user:core_dev_pass@localhost:5432/cinema_core',
  JWT_ACCESS_SECRET: 'dev_jwt_access_secret_must_be_at_least_32_bytes_long_12345',
  PAYMENT_API_KEY: 'dev_payment_api_key_at_least_32_chars_long_abcdef',
  PAYMENT_WEBHOOK_SECRET: 'dev_webhook_hmac_secret_at_least_32_chars_long_xyz',
});

const TRUST_PROXY_PRESETS = new Set(['loopback', 'linklocal', 'uniquelocal']);

function isValidTrustProxyToken(token) {
  if (!token) return false;
  if (TRUST_PROXY_PRESETS.has(token)) return true;

  const slashIdx = token.indexOf('/');
  if (slashIdx === -1) {
    return net.isIP(token) !== 0;
  }

  const ip = token.slice(0, slashIdx);
  const prefixRaw = token.slice(slashIdx + 1);
  if (!/^\d+$/.test(prefixRaw)) return false;

  const prefix = Number(prefixRaw);
  const ipVersion = net.isIP(ip);
  if (ipVersion === 4) return prefix >= 0 && prefix <= 32;
  if (ipVersion === 6) return prefix >= 0 && prefix <= 128;
  return false;
}

function isValidTrustProxyString(value) {
  const tokens = value.split(',').map((part) => part.trim().toLowerCase());
  return tokens.length > 0 && tokens.every(isValidTrustProxyToken);
}

function validateProductionServiceKey(data, ctx) {
  if (data.NODE_ENV !== 'production') return;
  try {
    const pem = data.SERVICE_TOKEN_PRIVATE_KEY_PEM.replace(/\\n/g, '\n').trim();
    if (
      !pem.startsWith('-----BEGIN PRIVATE KEY-----') ||
      createPrivateKey(pem).asymmetricKeyType !== 'ed25519'
    ) {
      throw new Error('Invalid private key');
    }
  } catch {
    ctx.addIssue({
      code: 'custom',
      path: ['SERVICE_TOKEN_PRIVATE_KEY_PEM'],
      message: 'Production requires a valid Ed25519 PKCS#8 private key',
    });
  }
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    CLOUDINARY_URL: z
      .string()
      .default('')
      .refine(
        (value) =>
          !value ||
          new RegExp('^cloudinary://[0-9]+:[a-zA-Z0-9_-]+@' + POSTER_CLOUD_NAME + '$').test(value),
        'Cấu hình Cloudinary không hợp lệ',
      ),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    GLOBAL_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),
    GLOBAL_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
    TRUST_PROXY: z
      .preprocess(
        (value) => {
          if (value === undefined || value === '') return false;
          if (typeof value === 'boolean' || typeof value === 'number') return value;

          const normalized = String(value).trim().toLowerCase();
          if (normalized === 'true') return true;
          if (normalized === 'false') return false;
          if (/^\d+$/.test(normalized)) return Number(normalized);

          return normalized;
        },
        z.union([
          z.boolean(),
          z.number().int().nonnegative(),
          z.string().refine(isValidTrustProxyString, {
            message:
              'TRUST_PROXY phải là boolean, số nguyên >= 0, hoặc danh sách loopback/linklocal/uniquelocal/IP/CIDR hợp lệ',
          }),
        ]),
      )
      .default(false),
    CORE_DATABASE_URL: z.string().min(1),
    CLIENT_ORIGIN: z.string().default('http://localhost:5173'),
    PUBLIC_API_URL: z.string().default('http://localhost:4000'),
    JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET phải dài tối thiểu 32 ký tự'),
    JWT_ISSUER: z.string().default('cinema-core-api'),
    JWT_AUDIENCE: z.string().default('cinema-web-client'),
    ACCESS_TOKEN_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(900),
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(30).default(7),
    GUEST_TOKEN_TTL_SECONDS: z.coerce.number().int().min(600).max(86400).default(1800),
    GUEST_TOKEN_MIN_REMAINING_SECONDS: z.coerce.number().int().min(60).max(3600).default(600),
    GUEST_SESSION_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
    GUEST_SESSION_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
    IDEMPOTENCY_TTL_SECONDS: z.coerce.number().int().min(60).max(604800).default(86400),
    IDEMPOTENCY_LOCK_TTL_SECONDS: z.coerce.number().int().min(5).max(300).default(60),
    SEAT_HOLD_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
    SEAT_HOLD_RELEASE_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
    SEAT_HOLD_TRANSFER_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
    SEAT_POLLING_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(240),
    PASSWORD_RESET_TTL_MINUTES: z.coerce.number().int().min(5).max(1440).default(30),
    COOKIE_SECURE: z.preprocess((value) => {
      if (value === undefined || value === null) return undefined;
      if (typeof value === 'boolean') return value;
      const normalized = String(value).trim().toLowerCase();
      if (normalized === '') return undefined;
      if (normalized === 'true') return true;
      if (normalized === 'false') return false;
      return value;
    }, z.boolean().optional()),
    PAYMENT_SERVICE_URL: z.string().default('http://localhost:4001'),
    PAYMENT_API_KEY: z.string().min(16),
    PAYMENT_WEBHOOK_SECRET: z.string().min(16),
    NOTIFICATION_SERVICE_URL: z.string().default('http://localhost:4002'),
    SERVICE_TOKEN_PRIVATE_KEY_PEM: z.string().optional().default(''),
    BOOKING_PAYMENT_TTL_SECONDS: z.coerce.number().int().min(60).max(3600).default(600),
    BOOKING_EXPIRY_BUFFER_SECONDS: z.coerce.number().int().min(0).max(600).default(60),
    BOOKING_EXPIRY_JOB_INTERVAL_MS: z.coerce.number().int().min(1000).max(300000).default(30000),
    BOOKING_CANCEL_MIN_MINUTES: z.coerce.number().int().min(0).max(1440).default(120),
    BOOKING_CREATE_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
    BOOKING_PAYMENT_SESSION_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(20),
    BOOKING_CANCEL_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
    STAFF_CHECK_IN_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(60),
  })
  .superRefine(validateProductionServiceKey);

const parseEnv = createEnvLoader({
  serviceName: '@cinema/api',
  schema: envSchema,
  devDefaults: DEV_DEFAULTS,
});

function isValidPort(value) {
  if (value === undefined || value === null || String(value).trim() === '') return false;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 65535;
}

export function loadEnv(rawEnv = process.env) {
  const hydratedEnv = isValidPort(rawEnv.PORT) ? { ...rawEnv, API_PORT: rawEnv.PORT } : rawEnv;
  const data = parseEnv(hydratedEnv);
  return {
    ...data,
    COOKIE_SECURE: data.COOKIE_SECURE ?? data.NODE_ENV === 'production',
    allowedOrigins: data.CLIENT_ORIGIN.split(',')
      .map((s) => s.trim())
      .filter(Boolean),
  };
}

export const env = loadEnv();
