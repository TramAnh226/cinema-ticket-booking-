import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

describe('GET /api/v1/showtimes', () => {
  const mockShowtimes = [
    {
      id: 'showtime-1',
      format: '2D',
      startsAt: '2026-12-20T10:00:00.000Z',
      endsAt: '2026-12-20T12:00:00.000Z',
      movieTitle: 'Phim mẫu',
      cinemaName: 'Rạp mẫu',
      screenName: 'Phòng 1',
    },
  ];

  function createTestApp() {
    const showtimeModel = {
      listShowtimes: vi.fn().mockResolvedValue(mockShowtimes),
    };

    return {
      app: createApp({ showtimeModel }),
      showtimeModel,
    };
  }

  it('returns showtimes with a valid date', async () => {
    const { app, showtimeModel } = createTestApp();

    const res = await request(app)
      .get('/api/v1/showtimes')
      .query({ date: '2026-12-20' });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual(mockShowtimes);
    expect(showtimeModel.listShowtimes).toHaveBeenCalledWith({
      date: '2026-12-20',
    });
  });

  it('accepts all supported filters', async () => {
    const { app, showtimeModel } = createTestApp();

    const query = {
      cinemaId: '550e8400-e29b-41d4-a716-446655440000',
      date: '2026-12-20',
      format: 'IMAX',
      timeSlot: 'evening',
    };

    const res = await request(app)
      .get('/api/v1/showtimes')
      .query(query);

    expect(res.status).toBe(200);
    expect(showtimeModel.listShowtimes).toHaveBeenCalledWith(query);
  });

  it('rejects missing date', async () => {
    const { app, showtimeModel } = createTestApp();

    const res = await request(app).get('/api/v1/showtimes');

    expect(res.status).toBe(400);
    expect(showtimeModel.listShowtimes).not.toHaveBeenCalled();
  });

  it('rejects invalid date', async () => {
    const { app, showtimeModel } = createTestApp();

    const res = await request(app)
      .get('/api/v1/showtimes')
      .query({ date: '2026-02-30' });

    expect(res.status).toBe(400);
    expect(showtimeModel.listShowtimes).not.toHaveBeenCalled();
  });

  it('rejects unsupported format', async () => {
    const { app, showtimeModel } = createTestApp();

    const res = await request(app)
      .get('/api/v1/showtimes')
      .query({
        date: '2026-12-20',
        format: '4D',
      });

    expect(res.status).toBe(400);
    expect(showtimeModel.listShowtimes).not.toHaveBeenCalled();
  });

  it('rejects unsupported time slot', async () => {
    const { app, showtimeModel } = createTestApp();

    const res = await request(app)
      .get('/api/v1/showtimes')
      .query({
        date: '2026-12-20',
        timeSlot: 'midnight',
      });

    expect(res.status).toBe(400);
    expect(showtimeModel.listShowtimes).not.toHaveBeenCalled();
  });

  it('rejects invalid cinema ID', async () => {
    const { app, showtimeModel } = createTestApp();

    const res = await request(app)
      .get('/api/v1/showtimes')
      .query({
        date: '2026-12-20',
        cinemaId: 'not-a-uuid',
      });

    expect(res.status).toBe(400);
    expect(showtimeModel.listShowtimes).not.toHaveBeenCalled();
  });

  it('rejects unknown query parameters', async () => {
    const { app, showtimeModel } = createTestApp();

    const res = await request(app)
      .get('/api/v1/showtimes')
      .query({
        date: '2026-12-20',
        unknown: 'value',
      });

    expect(res.status).toBe(400);
    expect(showtimeModel.listShowtimes).not.toHaveBeenCalled();
  });
});

describe('GET /api/v1/showtimes/:id', () => {
  const showtimeId = '550e8400-e29b-41d4-a716-446655440000';

  const mockShowtime = {
    id: showtimeId,
    movieId: '701a747f-955a-45eb-afbd-5f76bd8bd904',
    movieTitle: 'Phim mẫu',
    posterUrl: null,
    cinemaId: '12173721-36f2-4102-b7d3-d248ce42d89e',
    cinemaName: 'Rạp mẫu',
    screenId: '03f56204-2891-4199-85e2-32bacb48053d',
    screenName: 'Phòng 1',
    startsAt: '2026-12-20T10:00:00.000Z',
    endsAt: '2026-12-20T12:00:00.000Z',
    format: '2D',
    status: 'on_sale',
    pricing: {
      basePrice: 75000,
      formatSurcharge: 0,
      vipMultiplier: 1.25,
      coupleMultiplier: 2.1,
    },
  };

  function createTestApp(showtime = mockShowtime) {
    const showtimeModel = {
      listShowtimes: vi.fn(),
      getShowtimeById: vi.fn().mockResolvedValue(showtime),
    };

    return {
      app: createApp({ showtimeModel }),
      showtimeModel,
    };
  }

  it('returns showtime details with pricing', async () => {
    const { app, showtimeModel } = createTestApp();

    const res = await request(app).get(`/api/v1/showtimes/${showtimeId}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual(mockShowtime);
    expect(showtimeModel.getShowtimeById).toHaveBeenCalledWith(showtimeId);
  });

  it('returns 404 when showtime does not exist', async () => {
    const { app, showtimeModel } = createTestApp(null);

    const res = await request(app).get(`/api/v1/showtimes/${showtimeId}`);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('SHOWTIME_NOT_FOUND');
  });

  it('rejects an invalid showtime ID', async () => {
    const { app, showtimeModel } = createTestApp();

    const res = await request(app).get('/api/v1/showtimes/invalid-id');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(showtimeModel.getShowtimeById).not.toHaveBeenCalled();
  });
});
