import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

describe('GET /api/v1/showtimes/:showtimeId/seats', () => {
  const showtimeId = '550e8400-e29b-41d4-a716-446655440000';

  const mockSeats = [
    {
      id: '650e8400-e29b-41d4-a716-446655440001',
      rowLabel: 'A',
      colNumber: 1,
      seatType: 'normal',
      status: 'available',
      expiresAt: null,
    },
    {
      id: '650e8400-e29b-41d4-a716-446655440002',
      rowLabel: 'A',
      colNumber: 2,
      seatType: 'vip',
      status: 'held',
      expiresAt: '2026-12-20T10:30:00.000Z',
    },
    {
      id: '650e8400-e29b-41d4-a716-446655440003',
      rowLabel: 'A',
      colNumber: 3,
      seatType: 'normal',
      status: 'booked',
      expiresAt: null,
    },
  ];


  function createTestApp(seats = mockSeats) {
    const seatModel = {
      getSeatStatuses: vi.fn().mockResolvedValue(seats),
    };

    return {
      app: createApp({ seatModel }),
      seatModel,
    };
  }

  it('returns seat statuses for a valid showtime', async () => {
    const { app, seatModel } = createTestApp();

    const res = await request(app)
      .get(`/api/v1/showtimes/${showtimeId}/seats`);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual(mockSeats);
    expect(seatModel.getSeatStatuses).toHaveBeenCalledWith(showtimeId);
  });

  it('returns an empty array when the showtime has no seats', async () => {
    const { app } = createTestApp([]);

    const res = await request(app)
      .get(`/api/v1/showtimes/${showtimeId}/seats`);

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
  });

  it('returns 404 when the showtime does not exist', async () => {
    const { app, seatModel } = createTestApp(null);

    seatModel.getSeatStatuses.mockResolvedValue(null);

    const res = await request(app)
      .get(`/api/v1/showtimes/${showtimeId}/seats`);

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('SHOWTIME_NOT_FOUND');
  });

  it('rejects an invalid showtime ID', async () => {
    const { app, seatModel } = createTestApp();

    const res = await request(app)
      .get('/api/v1/showtimes/not-a-uuid/seats');

    expect(res.status).toBe(400);
    expect(seatModel.getSeatStatuses).not.toHaveBeenCalled();
  });

  it('enforces seat polling rate limit on GET /api/v1/showtimes/:showtimeId/seats', async () => {
    const seatModel = {
      getSeatStatuses: vi.fn().mockResolvedValue(mockSeats),
    };
    const app = createApp({ seatModel, seatPollingRateLimitMax: 2 });

    const r1 = await request(app).get(`/api/v1/showtimes/${showtimeId}/seats`);
    const r2 = await request(app).get(`/api/v1/showtimes/${showtimeId}/seats`);
    const r3 = await request(app).get(`/api/v1/showtimes/${showtimeId}/seats`);

    expect(r1.status).toBe(200);
    expect(r2.status).toBe(200);
    expect(r3.status).toBe(429);
    expect(r3.body.error.code).toBe('RATE_LIMITED');
    expect(r3.headers['retry-after']).toBeTruthy();
  });
});
