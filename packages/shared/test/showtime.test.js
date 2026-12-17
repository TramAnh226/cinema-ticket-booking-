import { describe, expect, it } from 'vitest';
import { showtimeListQuerySchema } from '../src/index.js';

describe('Showtime list query schema', () => {
  it('accepts a valid query with all filters', () => {
    const query = {
      cinemaId: '00000000-0000-4000-8000-000000000001',
      date: '2026-12-09',
      format: '2D',
      timeSlot: 'evening',
    };

    expect(showtimeListQuerySchema.parse(query)).toEqual(query);
  });

  it('accepts a query with only the required date', () => {
    expect(showtimeListQuerySchema.parse({
      date: '2026-12-09',
    })).toEqual({
      date: '2026-12-09',
    });
  });

  it.each([
    {},
    { date: '09-12-2026' },
    { date: '2026-02-30' },
    { date: '2026-12-09', cinemaId: 'invalid-uuid' },
    { date: '2026-12-09', format: '4DX' },
    { date: '2026-12-09', timeSlot: 'midnight' },
    { date: '2026-12-09', unknown: 'value' },
  ])('rejects invalid query %j', (query) => {
    expect(showtimeListQuerySchema.safeParse(query).success).toBe(false);
  });

  it.each(['morning', 'afternoon', 'evening', 'night'])(
    'accepts time slot %s',
    (timeSlot) => {
      expect(showtimeListQuerySchema.safeParse({
        date: '2026-12-09',
        timeSlot,
      }).success).toBe(true);
    },
  );
});
