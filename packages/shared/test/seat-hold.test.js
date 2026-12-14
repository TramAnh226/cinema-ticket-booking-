import { describe, expect, it } from 'vitest';
import { createSeatHoldSchema, seatHoldIdParamsSchema } from '../src/index.js';

const showtimeId = 'b1254d8e-4433-45f8-aaa8-d52a91ff1001';
const seatIds = Array.from({ length: 9 }, (_, i) => `e085c962-424a-41a8-8ee8-3d984f17c10${i}`);
const validHold = { showtimeId, seatIds: [seatIds[0]] };

describe('createSeatHoldSchema', () => {
  it('accepts a single seat', () => {
    expect(createSeatHoldSchema.parse(validHold)).toEqual(validHold);
  });

  it('accepts eight distinct seats', () => {
    const hold = { showtimeId, seatIds: seatIds.slice(0, 8) };
    expect(createSeatHoldSchema.parse(hold)).toEqual(hold);
  });

  it.each([
    ['invalid showtime ID', { showtimeId: 'invalid' }],
    ['empty selection', { seatIds: [] }],
    ['nine seats', { seatIds }],
    [
      'duplicate seat even with different casing',
      { seatIds: [seatIds[0], seatIds[0].toUpperCase()] },
    ],
    ['invalid seat ID', { seatIds: ['invalid'] }],
    ['client-supplied owner', { userId: '40d623da-a9bc-4780-ac52-292a1e76c003' }],
  ])('rejects %s', (_, change) => {
    expect(createSeatHoldSchema.safeParse({ ...validHold, ...change }).success).toBe(false);
  });
});

describe('seatHoldIdParamsSchema', () => {
  it('requires a UUID for the hold route parameter', () => {
    const params = { id: '40d623da-a9bc-4780-ac52-292a1e76c003' };
    expect(seatHoldIdParamsSchema.parse(params)).toEqual(params);
    expect(seatHoldIdParamsSchema.safeParse({ id: 'invalid' }).success).toBe(false);
  });
});
