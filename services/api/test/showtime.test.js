import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

describe('GET /api/v1/showtimes', () => {
  const mockShowtimes = [
    {
      id: 'showtime-1',
      format: '2D',
      movie_title: 'Phim mẫu',
      cinema_name: 'Rạp mẫu',
      screen_name: 'Phòng 1',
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
