import '../src/openapi/extendZod.js';
import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { ROLES } from '@cinema/shared';
import { createApp } from '../src/app.js';
import { signAccessToken } from '../src/services/token.service.js';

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
      listShowtimes: vi.fn().mockResolvedValue({
        data: mockShowtimes,
        pagination: {
          page: 1,
          pageSize: 20,
          total: mockShowtimes.length,
          totalPages: 1,
        },
      }),
    };

    return {
      app: createApp({ showtimeModel }),
      showtimeModel,
    };
  }

  it('returns paginated showtimes with a valid date', async () => {
    const { app, showtimeModel } = createTestApp();

    const res = await request(app)
      .get('/api/v1/showtimes')
      .query({ date: '2026-12-20' });

    expect(res.status).toBe(200);
    expect(res.body.data).toEqual(mockShowtimes);
    expect(res.body.pagination).toEqual({
      page: 1,
      pageSize: 20,
      total: 1,
      totalPages: 1,
    });
    expect(showtimeModel.listShowtimes).toHaveBeenCalledWith({
      date: '2026-12-20',
      page: 1,
      pageSize: 20,
    });
  });

  it('accepts all supported filters including movieId and pagination', async () => {
    const { app, showtimeModel } = createTestApp();

    const query = {
      cinemaId: '550e8400-e29b-41d4-a716-446655440000',
      movieId: '660e8400-e29b-41d4-a716-446655440000',
      date: '2026-12-20',
      format: 'IMAX',
      timeSlot: 'evening',
      page: '2',
      pageSize: '50',
    };

    const res = await request(app)
      .get('/api/v1/showtimes')
      .query(query);

    expect(res.status).toBe(200);
    expect(showtimeModel.listShowtimes).toHaveBeenCalledWith({
      ...query,
      page: 2,
      pageSize: 50,
    });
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
    const { app } = createTestApp(null);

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

describe('Showtime operations API (admin & manager)', () => {
  const showtimeId = '550e8400-e29b-41d4-a716-446655440000';
  const movieId = '701a747f-955a-45eb-afbd-5f76bd8bd904';
  const cinemaA = '12173721-36f2-4102-b7d3-d248ce42d89e';
  const cinemaB = '22173721-36f2-4102-b7d3-d248ce42d89e';
  const screenA = '03f56204-2891-4199-85e2-32bacb48053d';
  const screenB = '13f56204-2891-4199-85e2-32bacb48053d';

  const basePayload = {
    movieId,
    screenId: screenA,
    format: '2D',
    startsAt: '2026-12-20T10:00:00+07:00',
    endsAt: '2026-12-20T12:00:00+07:00',
  };

  const mockCreated = {
    id: showtimeId,
    movieId,
    cinemaId: cinemaA,
    screenId: screenA,
    format: '2D',
    startsAt: '2026-12-20T03:00:00.000Z',
    endsAt: '2026-12-20T05:00:00.000Z',
    status: 'scheduled',
  };

  async function makeToken(role, cinemaIds = []) {
    return signAccessToken({
      userId: '99999999-0000-4000-8000-000000000001',
      role,
      cinemaIds,
    });
  }

  function createOpsApp(overrides = {}) {
    const showtimeModel = {
      listShowtimes: vi.fn().mockResolvedValue([]),
      getShowtimeById: vi.fn().mockResolvedValue(null),
      listAdminShowtimes: vi.fn().mockResolvedValue([mockCreated]),
      findScreenCinemaId: vi.fn().mockImplementation(async (sid) => {
        if (sid === screenA) return cinemaA;
        if (sid === screenB) return cinemaB;
        return null;
      }),
      findShowtimeScope: vi.fn().mockResolvedValue({ id: showtimeId, cinemaId: cinemaA, status: 'scheduled' }),
      createShowtime: vi.fn().mockResolvedValue(mockCreated),
      updateShowtime: vi.fn().mockResolvedValue({ ...mockCreated, format: '3D' }),
      updateShowtimeStatus: vi.fn().mockImplementation(async (_id, status) => ({
        ...mockCreated,
        status,
      })),
      ...overrides,
    };

    return { app: createApp({ showtimeModel }), showtimeModel };
  }

  it('enforces 401/403 on GET /admin/showtimes and scopes manager by cinemaIds', async () => {
    const { app, showtimeModel } = createOpsApp();
    const customerToken = await makeToken(ROLES.CUSTOMER);
    const staffToken = await makeToken(ROLES.STAFF, [cinemaA]);
    const managerToken = await makeToken(ROLES.MANAGER, [cinemaA]);
    const adminToken = await makeToken(ROLES.ADMIN);

    expect((await request(app).get('/api/v1/admin/showtimes')).status).toBe(401);
    expect(
      (await request(app).get('/api/v1/admin/showtimes').set('Authorization', `Bearer ${customerToken}`)).status,
    ).toBe(403);
    expect(
      (await request(app).get('/api/v1/admin/showtimes').set('Authorization', `Bearer ${staffToken}`)).status,
    ).toBe(403);

    const adminRes = await request(app)
      .get('/api/v1/admin/showtimes?status=scheduled')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(adminRes.status).toBe(200);
    expect(showtimeModel.listAdminShowtimes).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'scheduled' }),
    );

    const managerRes = await request(app)
      .get('/api/v1/admin/showtimes')
      .set('Authorization', `Bearer ${managerToken}`);
    expect(managerRes.status).toBe(200);
    expect(showtimeModel.listAdminShowtimes).toHaveBeenLastCalledWith(
      expect.objectContaining({ allowedCinemaIds: [cinemaA] }),
    );

    const forbiddenCinema = await request(app)
      .get(`/api/v1/admin/showtimes?cinemaId=${cinemaB}`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(forbiddenCinema.status).toBe(404);
    expect(forbiddenCinema.body.error.code).toBe('NOT_FOUND');
  });

  it('validates auth, payload, manager scope and overlap on POST /showtimes', async () => {
    const { app, showtimeModel } = createOpsApp();
    const customerToken = await makeToken(ROLES.CUSTOMER);
    const staffToken = await makeToken(ROLES.STAFF, [cinemaA]);
    const managerToken = await makeToken(ROLES.MANAGER, [cinemaA]);
    const adminToken = await makeToken(ROLES.ADMIN);

    expect((await request(app).post('/api/v1/showtimes').send(basePayload)).status).toBe(401);
    expect(
      (await request(app).post('/api/v1/showtimes').set('Authorization', `Bearer ${customerToken}`).send(basePayload)).status,
    ).toBe(403);
    expect(
      (await request(app).post('/api/v1/showtimes').set('Authorization', `Bearer ${staffToken}`).send(basePayload)).status,
    ).toBe(403);

    const badTime = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ ...basePayload, endsAt: basePayload.startsAt });
    expect(badTime.status).toBe(422);
    expect(badTime.body.error.code).toBe('VALIDATION_ERROR');

    const okRes = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(basePayload);
    expect(okRes.status).toBe(201);
    expect(okRes.body.data).toEqual(mockCreated);

    const wrongScope = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ ...basePayload, screenId: screenB });
    expect(wrongScope.status).toBe(404);
    expect(wrongScope.body.error.code).toBe('NOT_FOUND');

    const overlapErr = Object.assign(new Error('Khung giờ bị trùng'), { code: 'SHOWTIME_OVERLAP' });
    showtimeModel.createShowtime.mockRejectedValueOnce(overlapErr);
    const overlapRes = await request(app)
      .post('/api/v1/showtimes')
      .set('Authorization', `Bearer ${adminToken}`)
      .send(basePayload);
    expect(overlapRes.status).toBe(409);
    expect(overlapRes.body.error.code).toBe('SHOWTIME_OVERLAP');
  });

  it('validates auth, editability, overlap and manager scope on PATCH /showtimes/:id', async () => {
    const { app, showtimeModel } = createOpsApp();
    const customerToken = await makeToken(ROLES.CUSTOMER);
    const staffToken = await makeToken(ROLES.STAFF, [cinemaA]);
    const managerToken = await makeToken(ROLES.MANAGER, [cinemaB]);
    const adminToken = await makeToken(ROLES.ADMIN);

    expect((await request(app).patch(`/api/v1/showtimes/${showtimeId}`).send({ format: '3D' })).status).toBe(401);
    expect(
      (await request(app).patch(`/api/v1/showtimes/${showtimeId}`).set('Authorization', `Bearer ${customerToken}`).send({ format: '3D' })).status,
    ).toBe(403);
    expect(
      (await request(app).patch(`/api/v1/showtimes/${showtimeId}`).set('Authorization', `Bearer ${staffToken}`).send({ format: '3D' })).status,
    ).toBe(403);

    const okRes = await request(app)
      .patch(`/api/v1/showtimes/${showtimeId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ format: '3D' });
    expect(okRes.status).toBe(200);

    const wrongScope = await request(app)
      .patch(`/api/v1/showtimes/${showtimeId}`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ format: '3D' });
    expect(wrongScope.status).toBe(404);
    expect(wrongScope.body.error.code).toBe('NOT_FOUND');

    showtimeModel.updateShowtime.mockRejectedValueOnce(
      Object.assign(new Error('Không thể sửa suất chiếu đã mở bán'), { code: 'SHOWTIME_NOT_EDITABLE' }),
    );
    const notEditable = await request(app)
      .patch(`/api/v1/showtimes/${showtimeId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ format: 'IMAX' });
    expect(notEditable.status).toBe(409);
    expect(notEditable.body.error.code).toBe('SHOWTIME_NOT_EDITABLE');

    showtimeModel.updateShowtime.mockRejectedValueOnce(
      Object.assign(new Error('Khung giờ bị trùng'), { code: 'SHOWTIME_OVERLAP' }),
    );
    const overlap = await request(app)
      .patch(`/api/v1/showtimes/${showtimeId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ format: 'IMAX' });
    expect(overlap.status).toBe(409);
    expect(overlap.body.error.code).toBe('SHOWTIME_OVERLAP');
  });

  it('validates auth, transitions and manager scope on PATCH /showtimes/:id/status', async () => {
    const { app, showtimeModel } = createOpsApp();
    const customerToken = await makeToken(ROLES.CUSTOMER);
    const staffToken = await makeToken(ROLES.STAFF, [cinemaA]);
    const managerToken = await makeToken(ROLES.MANAGER, [cinemaB]);
    const adminToken = await makeToken(ROLES.ADMIN);

    expect((await request(app).patch(`/api/v1/showtimes/${showtimeId}/status`).send({ status: 'on_sale' })).status).toBe(401);
    expect(
      (await request(app).patch(`/api/v1/showtimes/${showtimeId}/status`).set('Authorization', `Bearer ${customerToken}`).send({ status: 'on_sale' })).status,
    ).toBe(403);
    expect(
      (await request(app).patch(`/api/v1/showtimes/${showtimeId}/status`).set('Authorization', `Bearer ${staffToken}`).send({ status: 'on_sale' })).status,
    ).toBe(403);

    for (const nextStatus of ['on_sale', 'started', 'completed']) {
      const res = await request(app)
        .patch(`/api/v1/showtimes/${showtimeId}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ status: nextStatus });
      expect(res.status).toBe(200);
      expect(res.body.data.status).toBe(nextStatus);
    }

    const wrongScope = await request(app)
      .patch(`/api/v1/showtimes/${showtimeId}/status`)
      .set('Authorization', `Bearer ${managerToken}`)
      .send({ status: 'on_sale' });
    expect(wrongScope.status).toBe(404);
    expect(wrongScope.body.error.code).toBe('NOT_FOUND');

    showtimeModel.updateShowtimeStatus.mockRejectedValueOnce(
      Object.assign(new Error('Chuyển trạng thái không hợp lệ'), {
        code: 'INVALID_SHOWTIME_STATUS_TRANSITION',
      }),
    );
    const badTransition = await request(app)
      .patch(`/api/v1/showtimes/${showtimeId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'started' });
    expect(badTransition.status).toBe(409);
    expect(badTransition.body.error.code).toBe('INVALID_SHOWTIME_STATUS_TRANSITION');
  });
});
