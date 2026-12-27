import { describe, expect, it, vi } from 'vitest';
import { createSeatModel } from '../src/models/seat.model.js';
import { createShowtimeModel } from '../src/models/showtime.model.js';

function createQueryChain(result) {
  const calls = [];
  const chain = {
    calls,
    join: vi.fn((...args) => {
      calls.push(['join', ...args]);
      return chain;
    }),
    leftJoin: vi.fn((...args) => {
      calls.push(['leftJoin', ...args]);
      return chain;
    }),
    select: vi.fn((...args) => {
      calls.push(['select', ...args]);
      return chain;
    }),
    where: vi.fn((...args) => {
      calls.push(['where', ...args]);
      return chain;
    }),
    whereIn: vi.fn((...args) => {
      calls.push(['whereIn', ...args]);
      return chain;
    }),
    whereNot: vi.fn((...args) => {
      calls.push(['whereNot', ...args]);
      return chain;
    }),
    whereRaw: vi.fn((...args) => {
      calls.push(['whereRaw', ...args]);
      return chain;
    }),
    modify: vi.fn((fn) => {
      calls.push(['modify', fn]);
      fn(chain);
      return chain;
    }),
    count: vi.fn((...args) => {
      calls.push(['count', ...args]);
      return chain;
    }),
    orderBy: vi.fn((...args) => {
      calls.push(['orderBy', ...args]);
      return chain;
    }),
    limit: vi.fn((...args) => {
      calls.push(['limit', ...args]);
      return chain;
    }),
    offset: vi.fn((...args) => {
      calls.push(['offset', ...args]);
      return chain;
    }),
    forUpdate: vi.fn(() => {
      calls.push(['forUpdate']);
      return chain;
    }),
    insert: vi.fn((payload) => {
      calls.push(['insert', payload]);
      return chain;
    }),
    update: vi.fn((payload) => {
      calls.push(['update', payload]);
      return chain;
    }),
    returning: vi.fn(() => {
      calls.push(['returning']);
      return Promise.resolve(result);
    }),
    first: vi.fn(() => {
      calls.push(['first']);
      return Promise.resolve(result);
    }),
    then(onFulfilled, onRejected) {
      return Promise.resolve(result).then(onFulfilled, onRejected);
    },
  };
  return chain;
}

function createSequencedConnection(results) {
  const queue = [...results];
  const createdChains = [];

  const fn = vi.fn((table) => {
    const next = queue.shift();
    const chain = createQueryChain(next);
    createdChains.push({ table, chain });
    return chain;
  });

  fn.fn = { now: vi.fn(() => 'NOW()') };
  fn.raw = vi.fn((sql, bindings) => ({ sql, bindings }));
  fn.transaction = vi.fn(async (callback) => callback(fn));
  fn.createdChains = createdChains;

  return fn;
}

const SHOWTIME_ID = '11111111-1111-4111-8111-111111111111';
const MOVIE_ID = '22222222-2222-4222-8222-222222222222';
const SCREEN_ID = '33333333-3333-4333-8333-333333333333';
const CINEMA_ID = '44444444-4444-4444-8444-444444444444';

describe('createSeatModel unit tests', () => {
  it('returns null when showtime or active screen/cinema does not exist', async () => {
    const connection = { raw: vi.fn().mockResolvedValue({ rows: [] }) };
    const model = createSeatModel(connection);

    expect(await model.getSeatStatuses(SHOWTIME_ID)).toBeNull();
    expect(connection.raw).toHaveBeenCalledTimes(1);
  });

  it('filters null seat rows and maps available, held, and booked statuses', async () => {
    const expiresAt = new Date('2026-12-25T10:10:00.000Z');
    const connection = {
      raw: vi.fn().mockResolvedValue({
        rows: [
          { id: null, rowLabel: null, colNumber: null, seatType: null, status: 'available', expiresAt: null },
          { id: 'seat-1', rowLabel: 'A', colNumber: 1, seatType: 'normal', status: 'available', expiresAt: null },
          { id: 'seat-2', rowLabel: 'A', colNumber: 2, seatType: 'vip', status: 'held', expiresAt },
          { id: 'seat-3', rowLabel: 'B', colNumber: 1, seatType: 'couple', status: 'booked', expiresAt: null },
        ],
      }),
    };
    const model = createSeatModel(connection);

    expect(await model.getSeatStatuses(SHOWTIME_ID)).toEqual([
      { id: 'seat-1', rowLabel: 'A', colNumber: 1, seatType: 'normal', status: 'available', expiresAt: null },
      { id: 'seat-2', rowLabel: 'A', colNumber: 2, seatType: 'vip', status: 'held', expiresAt },
      { id: 'seat-3', rowLabel: 'B', colNumber: 1, seatType: 'couple', status: 'booked', expiresAt: null },
    ]);
  });
});

describe('createShowtimeModel unit tests', () => {
  it('queries public share showtimes and filtered showtimes list', async () => {
    const shareRows = [{ id: SHOWTIME_ID, format: '2D' }];
    const listRows = [{ id: SHOWTIME_ID, movieTitle: 'Phim A', format: 'IMAX' }];
    const conn = createSequencedConnection([
      shareRows,
      listRows,
      { total: '1' },
      listRows,
      { total: '11' },
    ]);
    const model = createShowtimeModel(conn);

    expect(await model.listShareShowtimes(MOVIE_ID)).toEqual(shareRows);
    expect(await model.listShowtimes({ date: '2026-12-25' })).toEqual({
      data: listRows,
      pagination: {
        page: 1,
        pageSize: 20,
        total: 1,
        totalPages: 1,
      },
    });
    expect(
      await model.listShowtimes({
        date: '2026-12-25',
        cinemaId: CINEMA_ID,
        movieId: MOVIE_ID,
        format: 'IMAX',
        timeSlot: 'evening',
        page: 2,
        pageSize: 10,
      }),
    ).toEqual({
      data: listRows,
      pagination: {
        page: 2,
        pageSize: 10,
        total: 11,
        totalPages: 2,
      },
    });

    const filteredRowsChain = conn.createdChains[3].chain;
    const filteredCountChain = conn.createdChains[4].chain;
    expect(filteredRowsChain.where).toHaveBeenCalledWith('c.id', CINEMA_ID);
    expect(filteredRowsChain.where).toHaveBeenCalledWith('st.movie_id', MOVIE_ID);
    expect(filteredRowsChain.where).toHaveBeenCalledWith('st.format', 'IMAX');
    expect(filteredRowsChain.whereRaw).toHaveBeenCalledWith(
      expect.stringContaining('Asia/Ho_Chi_Minh'),
      ['2026-12-25', '18:00'],
    );
    expect(filteredRowsChain.limit).toHaveBeenCalledWith(10);
    expect(filteredRowsChain.offset).toHaveBeenCalledWith(10);
    expect(filteredCountChain.count).toHaveBeenCalledWith('* as total');
  });

  it('loads showtime detail with pricing rule, without pricing rule, or returns null when missing', async () => {
    const baseShowtime = {
      id: SHOWTIME_ID,
      movieId: MOVIE_ID,
      movieTitle: 'Phim A',
      posterUrl: null,
      cinemaId: CINEMA_ID,
      cinemaName: 'Rạp Q1',
      screenId: SCREEN_ID,
      screenName: 'Phòng 1',
      startsAt: '2026-12-19T12:00:00.000Z', // Saturday -> weekend in VN
      endsAt: '2026-12-19T14:00:00.000Z',
      format: 'IMAX',
      status: 'on_sale',
    };

    const conn = createSequencedConnection([
      undefined,
      baseShowtime,
      { basePrice: '90000', formatSurcharge: '40000', vipMultiplier: '1.25', coupleMultiplier: '2.10' },
      baseShowtime,
      undefined,
    ]);
    const model = createShowtimeModel(conn);

    expect(await model.getShowtimeById(SHOWTIME_ID)).toBeNull();

    const withPricing = await model.getShowtimeById(SHOWTIME_ID);
    expect(withPricing.pricing).toEqual({
      basePrice: 90000,
      formatSurcharge: 40000,
      vipMultiplier: 1.25,
      coupleMultiplier: 2.1,
    });
    expect(conn.createdChains[2].chain.where).toHaveBeenCalledWith({
      format: 'IMAX',
      day_type: 'weekend',
    });

    const withoutPricing = await model.getShowtimeById(SHOWTIME_ID);
    expect(withoutPricing.pricing).toBeNull();
  });

  it('lists admin showtimes with scope/filter handling and looks up screen/showtime scopes', async () => {
    const rawRow = {
      id: SHOWTIME_ID,
      movieId: MOVIE_ID,
      movieTitle: 'Phim A',
      cinemaId: CINEMA_ID,
      cinemaName: 'Rạp Q1',
      screenId: SCREEN_ID,
      screenName: 'Phòng 1',
      format: '2D',
      startsAt: new Date('2026-12-25T10:00:00.000Z'),
      endsAt: new Date('2026-12-25T12:00:00.000Z'),
      status: 'scheduled',
    };

    const conn = createSequencedConnection([
      [rawRow],
      { cinemaId: CINEMA_ID },
      undefined,
      { id: SHOWTIME_ID, cinemaId: CINEMA_ID, status: 'scheduled' },
      undefined,
    ]);
    const model = createShowtimeModel(conn);

    expect(await model.listAdminShowtimes({ allowedCinemaIds: [] })).toEqual([]);
    expect(conn).not.toHaveBeenCalled();

    const listed = await model.listAdminShowtimes({
      allowedCinemaIds: [CINEMA_ID],
      cinemaId: CINEMA_ID,
      screenId: SCREEN_ID,
      movieId: MOVIE_ID,
      date: '2026-12-25',
      status: 'scheduled',
      format: '2D',
    });
    expect(listed).toEqual([
      {
        ...rawRow,
        startsAt: '2026-12-25T10:00:00.000Z',
        endsAt: '2026-12-25T12:00:00.000Z',
      },
    ]);

    expect(await model.findScreenCinemaId(SCREEN_ID)).toBe(CINEMA_ID);
    expect(await model.findScreenCinemaId(SCREEN_ID)).toBeNull();
    expect(await model.findShowtimeScope(SHOWTIME_ID)).toEqual({
      id: SHOWTIME_ID,
      cinemaId: CINEMA_ID,
      status: 'scheduled',
    });
    expect(await model.findShowtimeScope(SHOWTIME_ID)).toBeNull();
  });

  it('validates createShowtime domain errors and creates scheduled showtime', async () => {
    const payload = {
      movieId: MOVIE_ID,
      screenId: SCREEN_ID,
      format: '2D',
      startsAt: '2026-12-25T10:00:00+07:00',
      endsAt: '2026-12-25T12:00:00+07:00',
    };

    const movieActive = { id: MOVIE_ID, title: 'Phim A', status: 'now_showing', duration_minutes: 100 };
    const screenActive = { id: SCREEN_ID, screenName: 'Phòng 1', cinemaId: CINEMA_ID, cinemaName: 'Rạp Q1' };

    // 1. Movie not found
    await expect(
      createShowtimeModel(createSequencedConnection([undefined])).createShowtime(payload),
    ).rejects.toMatchObject({ statusCode: 404, code: 'MOVIE_NOT_FOUND' });

    // 2. Movie ended
    await expect(
      createShowtimeModel(createSequencedConnection([{ ...movieActive, status: 'ended' }])).createShowtime(payload),
    ).rejects.toMatchObject({ statusCode: 409, code: 'MOVIE_ENDED' });

    // 3. Duration shorter than movie duration
    await expect(
      createShowtimeModel(
        createSequencedConnection([{ ...movieActive, duration_minutes: 150 }]),
      ).createShowtime(payload),
    ).rejects.toMatchObject({ statusCode: 422, code: 'VALIDATION_ERROR' });

    // 4. Screen not found
    await expect(
      createShowtimeModel(createSequencedConnection([movieActive, undefined])).createShowtime(payload),
    ).rejects.toMatchObject({ statusCode: 404, code: 'SCREEN_NOT_FOUND' });

    // 5. Overlap
    await expect(
      createShowtimeModel(
        createSequencedConnection([movieActive, screenActive, { id: 'other-id' }]),
      ).createShowtime(payload),
    ).rejects.toMatchObject({ statusCode: 409, code: 'SHOWTIME_OVERLAP' });

    // 6. Happy path
    const created = await createShowtimeModel(
      createSequencedConnection([
        movieActive,
        screenActive,
        undefined,
        [
          {
            id: SHOWTIME_ID,
            movie_id: MOVIE_ID,
            screen_id: SCREEN_ID,
            format: '2D',
            starts_at: new Date('2026-12-25T03:00:00.000Z'),
            ends_at: new Date('2026-12-25T05:00:00.000Z'),
            status: 'scheduled',
          },
        ],
      ]),
    ).createShowtime(payload);

    expect(created).toEqual({
      id: SHOWTIME_ID,
      movieId: MOVIE_ID,
      movieTitle: 'Phim A',
      cinemaId: CINEMA_ID,
      cinemaName: 'Rạp Q1',
      screenId: SCREEN_ID,
      screenName: 'Phòng 1',
      format: '2D',
      startsAt: '2026-12-25T03:00:00.000Z',
      endsAt: '2026-12-25T05:00:00.000Z',
      status: 'scheduled',
    });
  });

  it('validates updateShowtime guards and updates scheduled showtime', async () => {
    const current = {
      id: SHOWTIME_ID,
      movie_id: MOVIE_ID,
      screen_id: SCREEN_ID,
      format: '2D',
      starts_at: '2026-12-25T10:00:00+07:00',
      ends_at: '2026-12-25T12:00:00+07:00',
      status: 'scheduled',
    };
    const movie = { id: MOVIE_ID, title: 'Phim A', status: 'now_showing', duration_minutes: 100 };
    const screen = { id: SCREEN_ID, screenName: 'Phòng 1', cinemaId: CINEMA_ID, cinemaName: 'Rạp Q1' };

    await expect(
      createShowtimeModel(createSequencedConnection([undefined])).updateShowtime(SHOWTIME_ID, { format: '3D' }),
    ).rejects.toMatchObject({ statusCode: 404, code: 'NOT_FOUND' });

    await expect(
      createShowtimeModel(createSequencedConnection([{ ...current, status: 'on_sale' }])).updateShowtime(
        SHOWTIME_ID,
        { format: '3D' },
      ),
    ).rejects.toMatchObject({ statusCode: 409, code: 'SHOWTIME_NOT_EDITABLE' });

    await expect(
      createShowtimeModel(createSequencedConnection([current])).updateShowtime(SHOWTIME_ID, {
        startsAt: '2026-12-25T13:00:00+07:00',
      }),
    ).rejects.toMatchObject({ statusCode: 422, code: 'VALIDATION_ERROR' });

    await expect(
      createShowtimeModel(createSequencedConnection([current, undefined])).updateShowtime(SHOWTIME_ID, {
        format: '3D',
      }),
    ).rejects.toMatchObject({ statusCode: 404, code: 'MOVIE_NOT_FOUND' });

    await expect(
      createShowtimeModel(createSequencedConnection([current, { ...movie, status: 'ended' }])).updateShowtime(
        SHOWTIME_ID,
        { format: '3D' },
      ),
    ).rejects.toMatchObject({ statusCode: 409, code: 'MOVIE_ENDED' });

    await expect(
      createShowtimeModel(
        createSequencedConnection([current, { ...movie, duration_minutes: 150 }]),
      ).updateShowtime(SHOWTIME_ID, { endsAt: '2026-12-25T12:10:00+07:00' }),
    ).rejects.toMatchObject({ statusCode: 422, code: 'VALIDATION_ERROR' });

    await expect(
      createShowtimeModel(createSequencedConnection([current, movie, undefined])).updateShowtime(SHOWTIME_ID, {
        format: '3D',
      }),
    ).rejects.toMatchObject({ statusCode: 404, code: 'SCREEN_NOT_FOUND' });

    await expect(
      createShowtimeModel(createSequencedConnection([current, movie, screen, { id: 'overlap' }])).updateShowtime(
        SHOWTIME_ID,
        { format: '3D' },
      ),
    ).rejects.toMatchObject({ statusCode: 409, code: 'SHOWTIME_OVERLAP' });

    const updated = await createShowtimeModel(
      createSequencedConnection([
        current,
        movie,
        screen,
        undefined,
        [{ ...current, format: 'IMAX' }],
      ]),
    ).updateShowtime(SHOWTIME_ID, { format: 'IMAX' });

    expect(updated.format).toBe('IMAX');
    expect(updated.movieTitle).toBe('Phim A');
  });

  it('validates updateShowtimeStatus transitions including ended movie rules', async () => {
    const current = {
      id: SHOWTIME_ID,
      movie_id: MOVIE_ID,
      screen_id: SCREEN_ID,
      format: '2D',
      starts_at: '2026-12-25T10:00:00.000Z',
      ends_at: '2026-12-25T12:00:00.000Z',
      status: 'scheduled',
    };

    await expect(
      createShowtimeModel(createSequencedConnection([undefined])).updateShowtimeStatus(SHOWTIME_ID, 'on_sale'),
    ).rejects.toMatchObject({ statusCode: 404, code: 'NOT_FOUND' });

    await expect(
      createShowtimeModel(createSequencedConnection([current])).updateShowtimeStatus(SHOWTIME_ID, 'completed'),
    ).rejects.toMatchObject({ statusCode: 409, code: 'INVALID_SHOWTIME_STATUS_TRANSITION' });

    await expect(
      createShowtimeModel(createSequencedConnection([current, undefined])).updateShowtimeStatus(
        SHOWTIME_ID,
        'on_sale',
      ),
    ).rejects.toMatchObject({ statusCode: 404, code: 'MOVIE_NOT_FOUND' });

    await expect(
      createShowtimeModel(
        createSequencedConnection([current, { id: MOVIE_ID, status: 'ended' }]),
      ).updateShowtimeStatus(SHOWTIME_ID, 'on_sale'),
    ).rejects.toMatchObject({ statusCode: 409, code: 'MOVIE_ENDED' });

    // Ended movie is still allowed to transition started -> completed
    const completed = await createShowtimeModel(
      createSequencedConnection([
        { ...current, status: 'started' },
        { id: MOVIE_ID, status: 'ended' },
        [{ ...current, status: 'completed' }],
        { movieTitle: 'Phim A', cinemaId: CINEMA_ID, cinemaName: 'Rạp Q1', screenName: 'Phòng 1' },
      ]),
    ).updateShowtimeStatus(SHOWTIME_ID, 'completed');

    expect(completed.status).toBe('completed');
    expect(completed.cinemaName).toBe('Rạp Q1');
  });
});
