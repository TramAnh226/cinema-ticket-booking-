import { SignJWT } from 'jose';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { env } from '../src/config/env.js';

const cinemaId = '11111111-1111-4111-8111-111111111111';
const otherCinemaId = '22222222-2222-4222-8222-222222222222';
const showtimeId = '33333333-3333-4333-8333-333333333333';
const staffId = '44444444-4444-4444-8444-444444444444';
const bookingId = '55555555-5555-4555-8555-555555555555';

async function accessToken(role = 'staff', cinemaIds = [cinemaId], subject = staffId) {
  return new SignJWT({ role, cinemaIds })
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuer(env.JWT_ISSUER)
    .setAudience(env.JWT_AUDIENCE)
    .setSubject(subject)
    .setIssuedAt()
    .setExpirationTime('60s')
    .sign(new TextEncoder().encode(env.JWT_ACCESS_SECRET));
}

function createStaffBookingModel(bookingCinemaId = cinemaId) {
  return {
    findBookingByCodeForStaff: vi.fn(async (code) => ({
      bookingId,
      bookingCode: code,
      status: 'confirmed',
      cinemaId: bookingCinemaId,
      showtimeId,
      seats: [{ label: 'A1' }],
    })),
    findCinemaIdForShowtime: vi.fn(async () => cinemaId),
    listUpcomingShowtimesForStaff: vi.fn(async () => [{ id: showtimeId, movieTitle: 'Demo', cinemaId, cinemaName: 'Cinema Demo', screenName: 'Screen 1', startsAt: '2026-12-20T12:00:00.000Z', format: '2D' }]),
    checkInBooking: vi.fn(async ({ bookingId: id, actor }) => ({
      bookingId: id,
      bookingCode: 'DEMO0001',
      status: 'checked_in',
      checkedInAt: '2026-12-17T08:00:00.000Z',
      qrPayload: 'DEMO0001',
      seats: ['A1'],
      showtime: { id: showtimeId, movieTitle: 'Demo', cinemaId, cinemaName: 'Cinema Demo', screenId: '66666666-6666-4666-8666-666666666666', screenName: 'Screen 1', startsAt: '2026-12-20T12:00:00.000Z', endsAt: '2026-12-20T14:00:00.000Z', format: '2D' },
      actor,
    })),
    listShowtimeAudienceForStaff: vi.fn(async () => ({
      showtime: { id: showtimeId, movieTitle: 'Demo', cinemaName: 'Cinema Demo', screenName: 'Screen 1', startsAt: '2026-12-20T12:00:00.000Z', format: '2D' },
      audience: [{ bookingId, bookingCode: 'DEMO0001', customerName: 'Nguyễn An', status: 'checked_in', checkedInAt: '2026-12-17T08:00:00.000Z', seats: ['A1'] }],
    })),
  };
}

describe('Staff booking check-in and audience scope', () => {
  it('limits scans per staff account even when scanners share an IP', async () => {
    const bookingModel = createStaffBookingModel();
    const originalMax = env.STAFF_CHECK_IN_RATE_LIMIT_MAX;
    let app;
    try {
      env.STAFF_CHECK_IN_RATE_LIMIT_MAX = 1;
      app = createApp({ bookingModel });
    } finally {
      env.STAFF_CHECK_IN_RATE_LIMIT_MAX = originalMax;
    }
    const scan = (token) => request(app)
      .post('/api/v1/staff/bookings/check-in')
      .set('Authorization', `Bearer ${token}`)
      .send({ bookingCode: 'DEMO0001' });
    const token = await accessToken();
    await scan(token).expect(200);
    const blocked = await scan(token).expect(429);
    expect(blocked.body.error.code).toBe('RATE_LIMITED');
    expect(Number(blocked.headers['retry-after'])).toBeGreaterThan(0);
    expect(bookingModel.checkInBooking).toHaveBeenCalledTimes(1);
    await scan(await accessToken('staff', [cinemaId], '77777777-7777-4777-8777-777777777777')).expect(200);
  });

  it('normalizes scanned QR code and transitions only after staff cinema scope passes', async () => {
    const bookingModel = createStaffBookingModel();
    const app = createApp({ bookingModel });
    const token = await accessToken();
    const res = await request(app)
      .post('/api/v1/staff/bookings/check-in')
      .set('Authorization', `Bearer ${token}`)
      .send({ bookingCode: ' demo0001 ' });

    expect(res.status).toBe(200);
    expect(res.body.data).toMatchObject({ bookingCode: 'DEMO0001', status: 'checked_in', qrPayload: 'DEMO0001' });
    expect(res.headers['cache-control']).toBe('no-store');
    expect(bookingModel.findBookingByCodeForStaff).toHaveBeenCalledWith('DEMO0001');
    expect(bookingModel.checkInBooking).toHaveBeenCalledWith({ bookingId, actor: 'staff' });
  });

  it('returns 404 across cinema scope without transitioning the booking', async () => {
    const bookingModel = createStaffBookingModel(otherCinemaId);
    const app = createApp({ bookingModel });
    const token = await accessToken();
    const res = await request(app)
      .post('/api/v1/staff/bookings/check-in')
      .set('Authorization', `Bearer ${token}`)
      .send({ bookingCode: 'DEMO0001' });

    expect(res.status).toBe(404);
    expect(bookingModel.checkInBooking).not.toHaveBeenCalled();
  });

  it('lists showtime audience within the staff cinema scope', async () => {
    const bookingModel = createStaffBookingModel();
    const app = createApp({ bookingModel });
    const token = await accessToken();
    const res = await request(app)
      .get(`/api/v1/staff/showtimes/${showtimeId}/audience`)
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data.audience[0]).toMatchObject({ bookingCode: 'DEMO0001', seats: ['A1'] });
    expect(bookingModel.listShowtimeAudienceForStaff).toHaveBeenCalledWith(showtimeId);
  });

  it('lists only assigned upcoming showtimes for staff', async () => {
    const bookingModel = createStaffBookingModel();
    const app = createApp({ bookingModel });
    const token = await accessToken();
    const res = await request(app)
      .get('/api/v1/staff/showtimes')
      .set('Authorization', `Bearer ${token}`);

    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(bookingModel.listUpcomingShowtimesForStaff).toHaveBeenCalledWith([cinemaId], { includeAll: false });
  });

  it('rejects customer role and malformed booking code', async () => {
    const app = createApp({ bookingModel: createStaffBookingModel() });
    const customerToken = await accessToken('customer');
    const forbidden = await request(app)
      .post('/api/v1/staff/bookings/check-in')
      .set('Authorization', `Bearer ${customerToken}`)
      .send({ bookingCode: 'DEMO0001' });
    expect(forbidden.status).toBe(403);

    const staffToken = await accessToken();
    const invalid = await request(app)
      .post('/api/v1/staff/bookings/check-in')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ bookingCode: 'BAD' });
    expect(invalid.status).toBe(422);
  });
});
