import '../src/openapi/extendZod.js';
import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { createAnalyticsModel } from '../src/models/analytics.model.js';

describe('GET /api/v1/admin/analytics/dashboard', () => {
  function createTestApp(user) {
    const analyticsModel = { getDashboard: vi.fn().mockResolvedValue({ totals: {}, daily: [], movies: [], cinemas: [] }) };
    const authenticate = (req, _res, next) => { req.user = user; next(); };
    return { app: createApp({ analyticsModel, authenticate }), analyticsModel };
  }

  it('returns dashboard data and scopes manager requests to assigned cinemas', async () => {
    const { app, analyticsModel } = createTestApp({ role: 'manager', cinemaIds: ['cinema-1'] });
    const res = await request(app).get('/api/v1/admin/analytics/dashboard').query({
      from: '2026-12-01T00:00:00.000Z',
      to: '2026-12-31T23:59:59.999Z',
    });
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toContain('no-store');
    expect(analyticsModel.getDashboard).toHaveBeenCalledWith({
      from: '2026-12-01T00:00:00.000Z',
      to: '2026-12-31T23:59:59.999Z',
      cinemaIds: ['cinema-1'],
    });
  });

  const range = { from: '2026-12-01T00:00:00+07:00', to: '2027-01-01T00:00:00+07:00' };

  it.each(['staff', 'customer'])('denies %s before querying analytics', async role => {
    const { app, analyticsModel } = createTestApp({ role });
    const res = await request(app).get('/api/v1/admin/analytics/dashboard').query(range);
    expect(res.status).toBe(403);
    expect(analyticsModel.getDashboard).not.toHaveBeenCalled();
  });

  it('returns empty metrics without querying the database for an unassigned manager', async () => {
    const { app, analyticsModel } = createTestApp({ role: 'manager', cinemaIds: [] });
    const connection = vi.fn();
    analyticsModel.getDashboard.mockImplementation(createAnalyticsModel(connection).getDashboard);
    const res = await request(app).get('/api/v1/admin/analytics/dashboard').query(range);
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual({
      totals: { revenue: 0, bookings: 0, tickets: 0, capacity: 0, occupancyRate: 0 },
      daily: [], movies: [], cinemas: [],
    });
    expect(connection).not.toHaveBeenCalled();
  });

  it('rejects a reversed date range', async () => {
    const { app, analyticsModel } = createTestApp({ role: 'admin', cinemaIds: [] });
    const res = await request(app).get('/api/v1/admin/analytics/dashboard').query({
      from: '2026-12-31T00:00:00.000Z',
      to: '2026-12-01T00:00:00.000Z',
    });
    expect(res.status).toBe(422);
    expect(res.body.error.code).toBe('INVALID_DATE_RANGE');
    expect(analyticsModel.getDashboard).not.toHaveBeenCalled();
  });
});
