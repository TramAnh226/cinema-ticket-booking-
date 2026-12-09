import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

describe('GET /api/v1/showtimes/:showtimeId/seats', () => {
  const showtimeId = '550e8400-e29b-41d4-a716-446655440000';

  const mockSeats = [
    {
      id: '650e8400-e29b-41d4-a716-446655440001',
      row_label: 'A',
      col_number: 1,
      seat_type: 'normal',
      status: 'available',
      expires_at: null,
    },
    {
      id: '650e8400-e29b-41d4-a716-446655440002',
      row_label: 'A',
      col_number: 2,
      seat_type: 'vip',
      status: 'held',
      expires_at: '2026-12-20T10:30:00.000Z',
    },
    {
      id: '650e8400-e29b-41d4-a716-446655440003',
      row_label: 'A',
      col_number: 3,
      seat_type: 'normal',
      status: 'booked',
      expires_at: null,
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
});
