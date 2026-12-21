import crypto from 'node:crypto';
import { importPKCS8, SignJWT } from 'jose';
import { env } from '../config/env.js';

const accessSecretKey = new TextEncoder().encode(env.JWT_ACCESS_SECRET);

/**
 * Băm token ngẫu nhiên bằng SHA-256 trước khi lưu hoặc tra cứu trong CSDL.
 */
export function hashToken(rawToken) {
  return crypto.createHash('sha256').update(String(rawToken)).digest('hex');
}

export function generateOpaqueToken(bytes = 48) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function generateHexToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

/**
 * Ký JWT Access Token chuẩn HS256 (hạn ngắn 15 phút mặc định).
 */
export async function signAccessToken({ userId, role, cinemaIds = [], tokenVersion = 0 }) {
  return new SignJWT({
    role,
    cinemaIds,
    tokenVersion,
  })
    .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
    .setSubject(String(userId))
    .setIssuer(env.JWT_ISSUER)
    .setAudience(env.JWT_AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${env.ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(accessSecretKey);
}

/**
 * Ký Service Token Ed25519 (hạn 60 giây) để Core API gọi Notification Service.
 */
export async function signNotificationServiceToken({
  privateKeyPem = env.SERVICE_TOKEN_PRIVATE_KEY_PEM,
  scope = 'mail:send',
} = {}) {
  const normalizedPem = privateKeyPem?.replace(/\\n/g, '\n')?.trim();
  if (!normalizedPem || normalizedPem.includes('REPLACE_WITH_ED25519')) {
    return null;
  }

  const privateKey = await importPKCS8(normalizedPem, 'EdDSA');
  return new SignJWT({ scope })
    .setProtectedHeader({ alg: 'EdDSA', typ: 'JWT' })
    .setSubject('cinema-core-api')
    .setIssuer('cinema-core-api')
    .setAudience('notification-service')
    .setIssuedAt()
    .setExpirationTime('60s')
    .sign(privateKey);
}
