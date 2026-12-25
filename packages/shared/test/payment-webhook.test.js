import { describe, expect, it } from 'vitest';
import { paymentWebhookSchema } from '../src/index.js';

describe('Payment Webhook Zod schema unit tests', () => {
  const validPayload = {
    eventId: 'evt-payment-001',
    type: 'payment.succeeded',
    sessionId: 'sess-001',
    bookingRef: '11111111-1111-4111-8111-111111111111',
    amount: 150000,
    currency: 'VND',
    occurredAt: '2026-12-25T10:00:00.000Z',
  };

  it.each(['payment.succeeded', 'payment.failed', 'payment.expired'])(
    'accepts supported webhook event type %s',
    (type) => {
      expect(paymentWebhookSchema.parse({ ...validPayload, type })).toEqual({
        ...validPayload,
        type,
      });
    },
  );

  it('trims eventId and sessionId and allows omitted optional currency', () => {
    const withoutCurrency = { ...validPayload, eventId: '  evt-trim  ', sessionId: '  sess-trim  ' };
    delete withoutCurrency.currency;

    expect(paymentWebhookSchema.parse(withoutCurrency)).toEqual({
      ...withoutCurrency,
      eventId: 'evt-trim',
      sessionId: 'sess-trim',
    });
  });

  it('accepts occurredAt ISO datetime with explicit timezone offset', () => {
    const result = paymentWebhookSchema.parse({
      ...validPayload,
      occurredAt: '2026-12-25T17:00:00+07:00',
    });
    expect(result.occurredAt).toBe('2026-12-25T17:00:00+07:00');
  });

  it('rejects unsupported webhook event types', () => {
    expect(
      paymentWebhookSchema.safeParse({ ...validPayload, type: 'payment.refunded' }).success,
    ).toBe(false);
  });

  it.each([
    ['eventId', ''],
    ['eventId', 'e'.repeat(129)],
    ['sessionId', '   '],
    ['sessionId', 's'.repeat(129)],
  ])('rejects invalid string bounds for %s = %j', (field, value) => {
    expect(
      paymentWebhookSchema.safeParse({ ...validPayload, [field]: value }).success,
    ).toBe(false);
  });

  it('rejects invalid bookingRef UUID', () => {
    expect(
      paymentWebhookSchema.safeParse({ ...validPayload, bookingRef: 'not-a-uuid' }).success,
    ).toBe(false);
  });

  it.each([0, -50000, 150000.5, '150000'])(
    'rejects non-positive or non-integer amount %j',
    (amount) => {
      expect(
        paymentWebhookSchema.safeParse({ ...validPayload, amount }).success,
      ).toBe(false);
    },
  );

  it('rejects unsupported currency', () => {
    expect(
      paymentWebhookSchema.safeParse({ ...validPayload, currency: 'USD' }).success,
    ).toBe(false);
  });

  it.each(['2026-12-25T10:00:00', '2026-12-25', 'invalid-date'])(
    'rejects occurredAt missing timezone offset or invalid format (%s)',
    (occurredAt) => {
      expect(
        paymentWebhookSchema.safeParse({ ...validPayload, occurredAt }).success,
      ).toBe(false);
    },
  );
});
