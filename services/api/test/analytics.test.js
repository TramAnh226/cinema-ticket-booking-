import '../src/openapi/extendZod.js';
import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';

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
