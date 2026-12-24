import { describe, expect, it } from 'vitest';
import {
  createShowtimeSchema,
  manageShowtimeListQuerySchema,
  showtimeListQuerySchema,
  updateShowtimeSchema,
  updateShowtimeStatusSchema,
} from '../src/index.js';

describe('Showtime list query schema', () => {
  it('accepts a valid query with all filters including movieId and pagination', () => {
    const query = {
      cinemaId: '00000000-0000-4000-8000-000000000001',
      movieId: '00000000-0000-4000-8000-000000000002',
      date: '2026-12-09',
      format: '2D',
      timeSlot: 'evening',
      page: '2',
      pageSize: '50',
    };

    expect(showtimeListQuerySchema.parse(query)).toEqual({
      cinemaId: '00000000-0000-4000-8000-000000000001',
      movieId: '00000000-0000-4000-8000-000000000002',
      date: '2026-12-09',
      format: '2D',
      timeSlot: 'evening',
      page: 2,
      pageSize: 50,
    });
  });

  it('accepts a query with only the required date and applies pagination defaults', () => {
    expect(showtimeListQuerySchema.parse({
      date: '2026-12-09',
    })).toEqual({
      date: '2026-12-09',
      page: 1,
      pageSize: 20,
    });
  });

  it.each([
    {},
    { date: '09-12-2026' },
    { date: '2026-02-30' },
    { date: '2026-12-09', cinemaId: 'invalid-uuid' },
    { date: '2026-12-09', movieId: 'invalid-uuid' },
    { date: '2026-12-09', format: '4DX' },
    { date: '2026-12-09', timeSlot: 'midnight' },
    { date: '2026-12-09', page: '0' },
    { date: '2026-12-09', pageSize: '101' },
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

describe('Showtime management schemas', () => {
  const validIds = {
    movieId: '00000000-0000-4000-8000-000000000001',
    screenId: '00000000-0000-4000-8000-000000000002',
    cinemaId: '00000000-0000-4000-8000-000000000003',
  };

  it('validates manageShowtimeListQuerySchema', () => {
    expect(manageShowtimeListQuerySchema.parse({})).toEqual({});
    const full = {
      cinemaId: validIds.cinemaId,
      screenId: validIds.screenId,
      movieId: validIds.movieId,
      date: '2026-12-20',
      status: 'scheduled',
      format: 'IMAX',
    };
    expect(manageShowtimeListQuerySchema.parse(full)).toEqual(full);
    expect(manageShowtimeListQuerySchema.safeParse({ status: 'invalid' }).success).toBe(false);
    expect(manageShowtimeListQuerySchema.safeParse({ extra: 'nope' }).success).toBe(false);
  });

  it('validates createShowtimeSchema and enforces endsAt > startsAt', () => {
    const valid = {
      movieId: validIds.movieId,
      screenId: validIds.screenId,
      format: '2D',
      startsAt: '2026-12-20T10:00:00+07:00',
      endsAt: '2026-12-20T12:00:00+07:00',
    };
    expect(createShowtimeSchema.parse(valid)).toEqual(valid);

    for (const invalid of [
      { ...valid, endsAt: '2026-12-20T10:00:00+07:00' },
      { ...valid, endsAt: '2026-12-20T09:00:00+07:00' },
      { ...valid, movieId: 'not-a-uuid' },
      { ...valid, format: '4DX' },
      { ...valid, extra: true },
    ]) {
      expect(createShowtimeSchema.safeParse(invalid).success).toBe(false);
    }
  });

  it('validates updateShowtimeSchema partial payloads and rejects empty or inverted range', () => {
    expect(updateShowtimeSchema.parse({ format: '3D' })).toEqual({ format: '3D' });
    expect(
      updateShowtimeSchema.parse({
        startsAt: '2026-12-20T14:00:00+07:00',
        endsAt: '2026-12-20T16:00:00+07:00',
      }),
    ).toEqual({
      startsAt: '2026-12-20T14:00:00+07:00',
      endsAt: '2026-12-20T16:00:00+07:00',
    });

    expect(updateShowtimeSchema.safeParse({}).success).toBe(false);
    expect(
      updateShowtimeSchema.safeParse({
        startsAt: '2026-12-20T16:00:00+07:00',
        endsAt: '2026-12-20T14:00:00+07:00',
      }).success,
    ).toBe(false);
  });

  it('validates updateShowtimeStatusSchema', () => {
    for (const status of ['scheduled', 'on_sale', 'started', 'completed']) {
      expect(updateShowtimeStatusSchema.parse({ status })).toEqual({ status });
    }
    expect(updateShowtimeStatusSchema.safeParse({ status: 'cancelled' }).success).toBe(false);
    expect(
      updateShowtimeStatusSchema.safeParse({ status: 'on_sale', extra: 1 }).success,
    ).toBe(false);
  });
});
