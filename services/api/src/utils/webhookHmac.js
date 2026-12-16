import crypto from 'node:crypto';
import { env } from '../config/env.js';

export const DEFAULT_MAX_WEBHOOK_AGE_MS = 5 * 60 * 1000;

export function signPaymentWebhookPayload({ eventId, timestamp, rawBody, secret }) {
  const bodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody ?? '');
  const message = `${timestamp}.${eventId}.${bodyStr}`;
  return crypto.createHmac('sha256', secret).update(message).digest('hex');
}

export function verifyPaymentWebhookSignature({
  eventId,
  timestamp,
  rawBody,
  signature,
  secret = env.PAYMENT_WEBHOOK_SECRET,
  nowMs = Date.now(),
  maxAgeMs = DEFAULT_MAX_WEBHOOK_AGE_MS,
}) {
  if (!eventId || !timestamp || !signature || !secret) {
    return { valid: false, reason: 'MISSING_FIELDS' };
  }

  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || Math.abs(nowMs - tsNum) > maxAgeMs) {
    return { valid: false, reason: 'TIMESTAMP_EXPIRED' };
  }

  const expected = signPaymentWebhookPayload({ eventId, timestamp, rawBody, secret });
  const provided = String(signature).trim().toLowerCase();

  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(provided, 'utf8');

  if (
    expectedBuf.length !== providedBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    return { valid: false, reason: 'INVALID_SIGNATURE' };
  }

  return { valid: true };
}
