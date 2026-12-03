import crypto from 'node:crypto';

const MAX_WEBHOOK_AGE_MS = 5 * 60 * 1000; // 5 phút chống replay

export function signWebhookPayload({ eventId, timestamp, payload, secret }) {
  const rawBody = typeof payload === 'string' ? payload : JSON.stringify(payload);
  const message = `${timestamp}.${eventId}.${rawBody}`;
  return crypto.createHmac('sha256', secret).update(message).digest('hex');
}

export function verifyWebhookSignature({
  eventId,
  timestamp,
  payload,
  signature,
  secret,
  nowMs = Date.now(),
}) {
  if (!eventId || !timestamp || !signature || !secret) {
    return { valid: false, reason: 'MISSING_FIELDS' };
  }

  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || Math.abs(nowMs - tsNum) > MAX_WEBHOOK_AGE_MS) {
    return { valid: false, reason: 'TIMESTAMP_EXPIRED' };
  }

  const expected = signWebhookPayload({ eventId, timestamp, payload, secret });
  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(String(signature), 'utf8');

  if (expectedBuf.length !== providedBuf.length || !crypto.timingSafeEqual(expectedBuf, providedBuf)) {
    return { valid: false, reason: 'INVALID_SIGNATURE' };
  }

  return { valid: true };
}
