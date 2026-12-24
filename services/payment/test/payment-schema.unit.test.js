import { describe, expect, it } from 'vitest';
import { createSessionSchema, simulateOutcomeSchema } from '../src/services/payment.service.js';

describe('Payment schemas unit', () => {
  const valid = { bookingRef: '550e8400-e29b-41d4-a716-446655440000', bookingCode: 'BOOK1234', amount: 75000, currency: 'VND', returnUrl: 'https://cinema.example/lookup' };
  it('accepts a valid session', () => expect(createSessionSchema.parse(valid)).toEqual(valid));
  it('normalizes booking code and numeric database amount', () => {
    expect(createSessionSchema.parse({ ...valid, bookingCode: ' book1234 ', amount: '75000' })).toMatchObject({ bookingCode: 'BOOK1234', amount: 75000 });
  });
  it.each([
    ['bookingRef', 'bad-id'], ['bookingCode', 'SHORT'], ['amount', 0], ['amount', -1],
    ['amount', 1.5], ['currency', 'USD'], ['returnUrl', 'not-url'], ['expiresAt', 'tomorrow'],
    ['description', 'x'.repeat(256)], ['unknownField', true],
  ])('rejects invalid %s = %s', (field, value) => expect(createSessionSchema.safeParse({ ...valid, [field]: value }).success).toBe(false));
  it('requires bookingRef', () => {
    const input = { ...valid };
    delete input.bookingRef;
    expect(createSessionSchema.safeParse(input).success).toBe(false);
  });
  it.each(['paid', 'failed', 'expired'])('accepts simulator outcome %s', (outcome) => expect(simulateOutcomeSchema.parse({ outcome })).toEqual({ outcome }));
  it('rejects an unsupported simulator outcome', () => expect(simulateOutcomeSchema.safeParse({ outcome: 'refunded' }).success).toBe(false));
});
