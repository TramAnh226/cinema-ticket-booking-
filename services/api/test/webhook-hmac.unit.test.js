import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MAX_WEBHOOK_AGE_MS,
  signPaymentWebhookPayload,
  verifyPaymentWebhookSignature,
} from '../src/utils/webhookHmac.js';

describe('Core API webhookHmac unit tests', () => {
  const secret = 'core-webhook-unit-test-secret-key';
  const timestamp = '1800000000000';
  const nowMs = Number(timestamp);
  const eventId = 'evt-core-001';
  const rawBody = JSON.stringify({
    eventId,
    type: 'payment.succeeded',
    sessionId: 'sess-001',
    bookingRef: '11111111-1111-4111-8111-111111111111',
    amount: 150000,
  });
  const signature = signPaymentWebhookPayload({ eventId, timestamp, rawBody, secret });

  it('verifies a valid signature with JSON string rawBody', () => {
    expect(
      verifyPaymentWebhookSignature({ eventId, timestamp, rawBody, signature, secret, nowMs }),
    ).toEqual({ valid: true });
  });

  it('produces identical signature and verifies UTF-8 Buffer rawBody', () => {
    const utf8Body = '{"note":"Vé xem phim CineVN"}';
    const buf = Buffer.from(utf8Body, 'utf8');
    const sigStr = signPaymentWebhookPayload({ eventId, timestamp, rawBody: utf8Body, secret });
    const sigBuf = signPaymentWebhookPayload({ eventId, timestamp, rawBody: buf, secret });

    expect(sigBuf).toBe(sigStr);
    expect(
      verifyPaymentWebhookSignature({
        eventId,
        timestamp,
        rawBody: buf,
        signature: sigBuf,
        secret,
        nowMs,
      }),
    ).toEqual({ valid: true });
  });

  it('normalizes uppercase and surrounding whitespace on provided signature', () => {
    expect(
      verifyPaymentWebhookSignature({
        eventId,
        timestamp,
        rawBody,
        signature: `  ${signature.toUpperCase()}  `,
        secret,
        nowMs,
      }),
    ).toEqual({ valid: true });
  });

  it.each(['eventId', 'timestamp', 'signature', 'secret'])(
    'returns MISSING_FIELDS when %s is empty',
    (field) => {
      const payload = { eventId, timestamp, rawBody, signature, secret, nowMs, [field]: '' };
      expect(verifyPaymentWebhookSignature(payload)).toEqual({
        valid: false,
        reason: 'MISSING_FIELDS',
      });
    },
  );

  it.each([-DEFAULT_MAX_WEBHOOK_AGE_MS, DEFAULT_MAX_WEBHOOK_AGE_MS])(
    'accepts exact 5-minute clock boundary (%i ms)',
    (offsetMs) => {
      expect(
        verifyPaymentWebhookSignature({
          eventId,
          timestamp,
          rawBody,
          signature,
          secret,
          nowMs: nowMs + offsetMs,
        }),
      ).toEqual({ valid: true });
    },
  );

  it.each([-(DEFAULT_MAX_WEBHOOK_AGE_MS + 1), DEFAULT_MAX_WEBHOOK_AGE_MS + 1])(
    'rejects expired timestamp outside 5-minute window (%i ms)',
    (offsetMs) => {
      expect(
        verifyPaymentWebhookSignature({
          eventId,
          timestamp,
          rawBody,
          signature,
          secret,
          nowMs: nowMs + offsetMs,
        }),
      ).toEqual({ valid: false, reason: 'TIMESTAMP_EXPIRED' });
    },
  );

  it.each(['NaN', 'not-a-number', 'Infinity'])(
    'rejects non-finite timestamp %s as TIMESTAMP_EXPIRED',
    (badTimestamp) => {
      expect(
        verifyPaymentWebhookSignature({
          eventId,
          timestamp: badTimestamp,
          rawBody,
          signature,
          secret,
          nowMs,
        }),
      ).toEqual({ valid: false, reason: 'TIMESTAMP_EXPIRED' });
    },
  );

  it('rejects a signature with wrong length', () => {
    expect(
      verifyPaymentWebhookSignature({
        eventId,
        timestamp,
        rawBody,
        signature: 'short-hex',
        secret,
        nowMs,
      }),
    ).toEqual({ valid: false, reason: 'INVALID_SIGNATURE' });
  });

  it('rejects an equal-length mismatched signature via timingSafeEqual', () => {
    const tampered = (signature[0] === 'a' ? 'b' : 'a') + signature.slice(1);
    expect(
      verifyPaymentWebhookSignature({
        eventId,
        timestamp,
        rawBody,
        signature: tampered,
        secret,
        nowMs,
      }),
    ).toEqual({ valid: false, reason: 'INVALID_SIGNATURE' });
  });

  it('rejects when rawBody, eventId, or secret is altered and honors custom maxAgeMs', () => {
    expect(
      verifyPaymentWebhookSignature({
        eventId,
        timestamp,
        rawBody: rawBody.replace('150000', '1000'),
        signature,
        secret,
        nowMs,
      }),
    ).toEqual({ valid: false, reason: 'INVALID_SIGNATURE' });

    expect(
      verifyPaymentWebhookSignature({
        eventId: 'evt-other',
        timestamp,
        rawBody,
        signature,
        secret,
        nowMs,
      }),
    ).toEqual({ valid: false, reason: 'INVALID_SIGNATURE' });

    expect(
      verifyPaymentWebhookSignature({
        eventId,
        timestamp,
        rawBody,
        signature,
        secret: 'wrong-secret',
        nowMs,
      }),
    ).toEqual({ valid: false, reason: 'INVALID_SIGNATURE' });

    expect(
      verifyPaymentWebhookSignature({
        eventId,
        timestamp,
        rawBody,
        signature,
        secret,
        nowMs: nowMs + 1001,
        maxAgeMs: 1000,
      }),
    ).toEqual({ valid: false, reason: 'TIMESTAMP_EXPIRED' });
  });
});
