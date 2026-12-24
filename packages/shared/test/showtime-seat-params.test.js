import { describe, expect, it } from 'vitest';
import { seatStatusParamsSchema, showtimeDetailParamsSchema } from '../src/index.js';

const VALID_UUID_LOWER = '11111111-1111-4111-8111-111111111111';
const VALID_UUID_UPPER = '550E8400-E29B-41D4-A716-446655440000';

describe('Showtime detail params schema', () => {
  it('accepts a valid lowercase UUID', () => {
    expect(showtimeDetailParamsSchema.parse({ id: VALID_UUID_LOWER })).toEqual({
      id: VALID_UUID_LOWER,
    });
  });

  it('accepts a valid uppercase UUID', () => {
    expect(showtimeDetailParamsSchema.parse({ id: VALID_UUID_UPPER })).toEqual({
      id: VALID_UUID_UPPER,
    });
  });

  it('rejects missing id parameter', () => {
    expect(showtimeDetailParamsSchema.safeParse({}).success).toBe(false);
  });

  it.each([
    '',
    'not-a-uuid',
    '12345',
    '11111111-1111-4111-8111-11111111111g',
    ` ${VALID_UUID_LOWER} `,
    null,
    123,
  ])('rejects invalid showtime id %j', (id) => {
    expect(showtimeDetailParamsSchema.safeParse({ id }).success).toBe(false);
  });

  it('rejects unknown extra fields because schema is strict', () => {
    expect(
      showtimeDetailParamsSchema.safeParse({
        id: VALID_UUID_LOWER,
        includePricing: true,
      }).success,
    ).toBe(false);
  });
});

describe('Seat status params schema', () => {
  it('accepts a valid lowercase showtimeId UUID', () => {
    expect(seatStatusParamsSchema.parse({ showtimeId: VALID_UUID_LOWER })).toEqual({
      showtimeId: VALID_UUID_LOWER,
    });
  });

  it('accepts a valid uppercase showtimeId UUID', () => {
    expect(seatStatusParamsSchema.parse({ showtimeId: VALID_UUID_UPPER })).toEqual({
      showtimeId: VALID_UUID_UPPER,
    });
  });

  it('rejects missing showtimeId parameter', () => {
    expect(seatStatusParamsSchema.safeParse({}).success).toBe(false);
  });

  it.each([
    '',
    'invalid-uuid',
    'showtime-001',
    '11111111-1111-4111-8111-11111111111z',
    ` ${VALID_UUID_LOWER} `,
    null,
    42,
  ])('rejects invalid showtimeId %j', (showtimeId) => {
    expect(seatStatusParamsSchema.safeParse({ showtimeId }).success).toBe(false);
  });

  it('strips unexpected fields outside showtimeId', () => {
    expect(
      seatStatusParamsSchema.parse({
        showtimeId: VALID_UUID_LOWER,
        extra: 'ignored',
      }),
    ).toEqual({
      showtimeId: VALID_UUID_LOWER,
    });
  });
});
