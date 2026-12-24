import { describe, expect, it } from 'vitest';
import { signWebhookPayload, verifyWebhookSignature } from '../src/utils/hmac.js';

describe('Payment HMAC unit', () => {
  const input = { eventId: 'payment-event-1', timestamp: '1800000000000', payload: { status: 'paid' }, secret: 'unit-test-only-secret' };
  const signed = { ...input, signature: signWebhookPayload(input), nowMs: Number(input.timestamp) };
  it('accepts the signed object payload', () => expect(verifyWebhookSignature(signed)).toEqual({ valid: true }));
  it('serializes an object consistently with its JSON string', () => {
    expect(signWebhookPayload({ ...input, payload: JSON.stringify(input.payload) })).toBe(signed.signature);
  });
  it.each(['eventId', 'timestamp', 'signature', 'secret'])('rejects missing %s', (field) => {
    expect(verifyWebhookSignature({ ...signed, [field]: '' })).toEqual({ valid: false, reason: 'MISSING_FIELDS' });
  });
  it.each([-300000, 300000])('accepts the inclusive clock boundary %i ms', (offset) => {
    expect(verifyWebhookSignature({ ...signed, nowMs: signed.nowMs + offset })).toEqual({ valid: true });
  });
  it.each([-300001, 300001])('rejects a timestamp outside the window %i ms', (offset) => {
    expect(verifyWebhookSignature({ ...signed, nowMs: signed.nowMs + offset }).reason).toBe('TIMESTAMP_EXPIRED');
  });
  it('rejects a nonnumeric timestamp', () => expect(verifyWebhookSignature({ ...signed, timestamp: 'NaN' }).reason).toBe('TIMESTAMP_EXPIRED'));
  it('rejects a signature of the wrong length', () => expect(verifyWebhookSignature({ ...signed, signature: 'abc' }).reason).toBe('INVALID_SIGNATURE'));
  it('rejects a mismatched signature of equal length', () => {
    const signature = (signed.signature[0] === '0' ? '1' : '0') + signed.signature.slice(1);
    expect(verifyWebhookSignature({ ...signed, signature }).reason).toBe('INVALID_SIGNATURE');
  });
});
