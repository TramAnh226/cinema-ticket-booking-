import '../src/openapi/extendZod.js';
import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import { ROLES } from '@cinema/shared';
import { createApp } from '../src/app.js';
import { sanitizeLoggedUrl } from '../src/config/logger.js';
import { AppError } from '../src/middlewares/errorHandler.js';
import { createBookingModel } from '../src/models/booking.model.js';
import { signAccessToken } from '../src/services/token.service.js';

const CINEMA_A = '11111111-1111-4111-8111-1111111111aa';
const CINEMA_B = '22222222-2222-4222-8222-2222222222bb';
const BOOKING_ID = '33333333-3333-4333-8333-3333333333cc';
const SHOWTIME_ID = '44444444-4444-4444-8444-4444444444dd';
const MOVIE_ID = '55555555-5555-4555-8555-5555555555ee';
const SCREEN_ID = '66666666-6666-4666-8666-6666666666ff';
const SEAT_ID = '77777777-7777-4777-8777-777777777711';
const ADMIN_ID = '88888888-8888-4888-8888-888888888822';
const MANAGER_ID = '99999999-9999-4999-8999-999999999933';
const STAFF_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaa44';
const CUSTOMER_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbb55';

const sampleAdminBooking = {
  bookingId: BOOKING_ID,
  bookingCode: 'ADM202699',
  status: 'confirmed',
  paymentSessionStatus: 'succeeded',
  seatSubtotal: 95000,
  comboSubtotal: 0,
  totalAmount: 95000,
  createdAt: '2026-12-26T10:00:00.000Z',
  expiresAt: '2026-12-26T10:15:00.000Z',
  cancelledAt: null,
  checkedInAt: null,
  canAdminCancel: true,
  seatCount: 1,
  seatLabels: ['A1'],
  customer: {
    fullName: 'Khách A',
    email: 'khach@example.com',
    phone: '0901234567',
  },
  showtime: {
    id: SHOWTIME_ID,
    movieId: MOVIE_ID,
    movieTitle: 'Đào, Phở và Piano',
    cinemaId: CINEMA_A,
    cinemaName: 'CineVN Quận 1',
    screenId: SCREEN_ID,
    screenName: 'Phòng 1',
    startsAt: '2026-12-28T12:00:00.000Z',
    format: '2D',
  },
  seats: [{ id: SEAT_ID, rowLabel: 'A', colNumber: 1, seatType: 'normal', seatPrice: 95000 }],
  combos: [],
};

async function tokenFor(role, userId, cinemaIds = []) {
  return signAccessToken({ userId, role, cinemaIds });
}

function createAdminBookingMockModel(overrides = {}) {
  return {
    findCinemaIdForBooking: vi.fn(async () => CINEMA_A),
    listAdminBookings: vi.fn(async () => ({
      data: [sampleAdminBooking],
      pagination: { page: 1, pageSize: 10, total: 1, totalPages: 1 },
    })),
    getAdminBookingById: vi.fn(async () => sampleAdminBooking),
    adminCancelBooking: vi.fn(async ({ reason }) => ({
      ...sampleAdminBooking,
      status: 'cancelled',
      canAdminCancel: false,
      cancelledAt: '2026-12-26T12:00:00.000Z',
      adminCancelReason: reason,
    })),
    ...overrides,
  };
}

function makeTrxMock({ showtimeRow, bookingRow, updatedBooking, detailRow, seatRows = [], ownerRow = null }) {
  const seatReleaseWhere = vi.fn().mockReturnValue({ update: vi.fn().mockResolvedValue(1) });

  const makeTable = (table) => {
    const t = String(table);
    if (t === 'showtimes') {
      return {
        where: () => ({ forUpdate: () => ({ first: async () => showtimeRow }) }),
      };
    }
    if (t === 'bookings') {
      return {
        where: () => ({
          forUpdate: () => ({ first: async () => bookingRow }),
          whereIn: () => ({
            update: () => ({ returning: async () => (updatedBooking ? [updatedBooking] : []) }),
          }),
        }),
      };
    }
    if (t === 'booking_seats') {
      return { where: seatReleaseWhere };
    }
    if (t === 'bookings as b') {
      return {
        join() { return this; },
        leftJoin() { return this; },
        select() { return this; },
        where() { return this; },
        first: async () => detailRow,
      };
    }
    if (t === 'booking_seats as bs') {
      return {
        join() { return this; },
        select() { return this; },
        where() { return this; },
        orderBy() { return this; },
        then(resolve) { return Promise.resolve(seatRows).then(resolve); },
      };
    }
    if (t === 'booking_combos as bc') {
      return {
        join() { return this; },
        select() { return this; },
        where() { return this; },
        orderBy() { return this; },
        then(resolve) { return Promise.resolve([]).then(resolve); },
      };
    }
    if (t === 'users') {
      return {
        select: () => ({ where: () => ({ first: async () => ownerRow }) }),
      };
    }
    throw new Error(`Unexpected table in mock trx: ${t}`);
  };

  const trx = vi.fn((table) => makeTable(table));
  trx.raw = vi.fn(async () => ({ rows: [{ now: new Date('2026-12-26T12:00:00.000Z') }] }));
  return { trx, seatReleaseWhere };
}

describe('Admin/Manager Bookings HTTP routes & RBAC (#95)', () => {
  it('enforces authentication, role authorization, and no-store cache headers', async () => {
    const bookingModel = createAdminBookingMockModel();
    const app = createApp({ bookingModel });

    const customerToken = await tokenFor(ROLES.CUSTOMER, CUSTOMER_ID);
    const staffToken = await tokenFor(ROLES.STAFF, STAFF_ID, [CINEMA_A]);
    const managerToken = await tokenFor(ROLES.MANAGER, MANAGER_ID, [CINEMA_A]);

    expect((await request(app).get('/api/v1/admin/bookings')).status).toBe(401);
    expect(
      (await request(app).get('/api/v1/admin/bookings').set('Authorization', `Bearer ${customerToken}`)).status,
    ).toBe(403);
    expect(
      (await request(app).get('/api/v1/admin/bookings').set('Authorization', `Bearer ${staffToken}`)).status,
    ).toBe(403);
    expect(
      (
        await request(app)
          .post(`/api/v1/admin/bookings/${BOOKING_ID}/cancel`)
          .set('Authorization', `Bearer ${managerToken}`)
          .send({ reason: 'Hủy sự cố kỹ thuật' })
      ).status,
    ).toBe(403);
  });

  it('scopes Manager list/detail to assigned cinemaIds and returns 404 for cross-cinema detail', async () => {
    const bookingModel = createAdminBookingMockModel({
      findCinemaIdForBooking: vi.fn(async () => CINEMA_B),
    });
    const app = createApp({ bookingModel });
    const managerToken = await tokenFor(ROLES.MANAGER, MANAGER_ID, [CINEMA_A]);

    const listRes = await request(app)
      .get('/api/v1/admin/bookings?status=confirmed&from=2026-12-01&to=2026-12-26&q=khach@example.com')
      .set('Authorization', `Bearer ${managerToken}`);

    expect(listRes.status).toBe(200);
    expect(listRes.headers['cache-control']).toContain('no-store');
    expect(bookingModel.listAdminBookings).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'confirmed',
        from: '2026-12-01',
        to: '2026-12-26',
        q: 'khach@example.com',
        scopeCinemaIds: [CINEMA_A],
      }),
    );

    const crossDetailRes = await request(app)
      .get(`/api/v1/admin/bookings/${BOOKING_ID}`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(crossDetailRes.status).toBe(404);
    expect(bookingModel.getAdminBookingById).not.toHaveBeenCalled();

    bookingModel.findCinemaIdForBooking.mockResolvedValueOnce(CINEMA_A);
    const inScopeRes = await request(app)
      .get(`/api/v1/admin/bookings/${BOOKING_ID}`)
      .set('Authorization', `Bearer ${managerToken}`);
    expect(inScopeRes.status).toBe(200);
    expect(inScopeRes.headers['cache-control']).toContain('no-store');
    expect(inScopeRes.body.data).not.toHaveProperty('paymentUrl');
    expect(inScopeRes.body.data).not.toHaveProperty('qrPayload');
  });

  it('allows Admin list/detail/cancel, validates cancel reason, and maps 409 business errors', async () => {
    const bookingModel = createAdminBookingMockModel();
    const app = createApp({ bookingModel });
    const adminToken = await tokenFor(ROLES.ADMIN, ADMIN_ID);

    const listRes = await request(app)
      .get('/api/v1/admin/bookings')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(listRes.status).toBe(200);
    expect(bookingModel.listAdminBookings).toHaveBeenCalledWith(
      expect.objectContaining({ scopeCinemaIds: null, page: 1, pageSize: 10 }),
    );

    const badDateRes = await request(app)
      .get('/api/v1/admin/bookings?from=2026-12-28&to=2026-12-26')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(badDateRes.status).toBe(400);

    const badReasonRes = await request(app)
      .post(`/api/v1/admin/bookings/${BOOKING_ID}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'ab' });
    expect(badReasonRes.status).toBe(422);

    const cancelRes = await request(app)
      .post(`/api/v1/admin/bookings/${BOOKING_ID}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Rạp bảo trì đột xuất' });
    expect(cancelRes.status).toBe(200);
    expect(cancelRes.headers['cache-control']).toContain('no-store');
    expect(cancelRes.body.data.status).toBe('cancelled');
    expect(cancelRes.body.data.adminCancelReason).toBe('Rạp bảo trì đột xuất');

    bookingModel.adminCancelBooking.mockRejectedValueOnce(
      new AppError(409, 'SHOWTIME_ALREADY_STARTED', 'Suất chiếu đã bắt đầu'),
    );
    const startedRes = await request(app)
      .post(`/api/v1/admin/bookings/${BOOKING_ID}/cancel`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ reason: 'Hủy sự cố' });
    expect(startedRes.status).toBe(409);
    expect(startedRes.body.error.code).toBe('SHOWTIME_ALREADY_STARTED');
  });

  it('redacts PII search query q from logged request URLs', () => {
    expect(sanitizeLoggedUrl('/api/v1/admin/bookings?status=confirmed&q=guest%40mail.com&page=1')).toBe(
      '/api/v1/admin/bookings?status=confirmed&q=[REDACTED]&page=1',
    );
    expect(sanitizeLoggedUrl('/api/v1/admin/bookings?q=0901234567')).toBe(
      '/api/v1/admin/bookings?q=[REDACTED]',
    );
  });
});

describe('Booking model Admin methods & cancel edge cases (#95)', () => {
  it('returns empty pagination immediately when Manager has no assigned cinemas or filters outside scope', async () => {
    const conn = vi.fn();
    const model = createBookingModel(conn);

    const emptyAssigned = await model.listAdminBookings({ scopeCinemaIds: [], page: 1, pageSize: 10 });
    expect(emptyAssigned).toEqual({
      data: [],
      pagination: { page: 1, pageSize: 10, total: 0, totalPages: 0 },
    });

    const outOfScopeCinema = await model.listAdminBookings({
      scopeCinemaIds: [CINEMA_A],
      cinemaId: CINEMA_B,
    });
    expect(outOfScopeCinema.data).toEqual([]);
    expect(conn).not.toHaveBeenCalled();
  });

  it('cancels a confirmed booking even <2h before showtime, frees seats, and dispatches cancellation email', async () => {
    const detailRow = {
      bookingId: BOOKING_ID,
      bookingCode: 'ADM202699',
      userId: CUSTOMER_ID,
      status: 'cancelled',
      seatSubtotal: 95000,
      comboSubtotal: 0,
      totalAmount: 95000,
      paymentAttemptCount: 1,
      paymentSessionId: 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa',
      paymentSessionStatus: 'succeeded',
      expiresAt: '2026-12-26T10:15:00.000Z',
      cancelledAt: '2026-12-26T12:00:00.000Z',
      checkedInAt: null,
      createdAt: '2026-12-26T10:00:00.000Z',
      guestName: null,
      guestEmail: null,
      guestPhone: null,
      userFullName: 'Nguyễn Khách',
      userEmail: 'khach@example.com',
      userPhone: '0901234567',
      showtimeId: SHOWTIME_ID,
      startsAt: '2026-12-26T12:30:00.000Z', // only 30 mins ahead (< 2h customer cutoff!)
      format: '2D',
      movieId: MOVIE_ID,
      movieTitle: 'Đào, Phở và Piano',
      cinemaId: CINEMA_A,
      cinemaName: 'CineVN Quận 1',
      screenId: SCREEN_ID,
      screenName: 'Phòng 1',
    };

    const { trx, seatReleaseWhere } = makeTrxMock({
      showtimeRow: { id: SHOWTIME_ID, starts_at: '2026-12-26T12:30:00.000Z' },
      bookingRow: {
        id: BOOKING_ID,
        booking_code: 'ADM202699',
        user_id: CUSTOMER_ID,
        status: 'confirmed',
        payment_attempt_count: 1,
        payment_session_id: 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa',
        payment_session_status: 'succeeded',
      },
      updatedBooking: { id: BOOKING_ID, status: 'cancelled' },
      detailRow,
      seatRows: [{ id: SEAT_ID, rowLabel: 'A', colNumber: 1, seatType: 'normal', seatPrice: 95000 }],
      ownerRow: { email: 'khach@example.com', full_name: 'Nguyễn Khách' },
    });

    const conn = vi.fn(() => ({
      select: () => ({ where: () => ({ first: async () => ({ id: BOOKING_ID, showtime_id: SHOWTIME_ID }) }) }),
    }));
    conn.transaction = async (cb) => cb(trx);

    const notificationClient = {
      enqueueBookingCancelled: vi.fn(() => ({ promise: Promise.resolve() })),
    };

    const model = createBookingModel(conn);
    const result = await model.adminCancelBooking({
      bookingId: BOOKING_ID,
      adminUserId: ADMIN_ID,
      reason: 'Hỗ trợ hủy sự cố máy chiếu',
      notificationClient,
      requestId: 'req-admin-1',
    });

    expect(result.status).toBe('cancelled');
    expect(result.adminCancelReason).toBe('Hỗ trợ hủy sự cố máy chiếu');
    expect(result).not.toHaveProperty('paymentUrl');
    expect(result).not.toHaveProperty('qrPayload');
    expect(seatReleaseWhere).toHaveBeenCalledWith({ booking_id: BOOKING_ID, active: true });
    expect(notificationClient.enqueueBookingCancelled).toHaveBeenCalledTimes(1);
  });

  it('blocks admin cancel with PAYMENT_SESSION_ACTIVE when pending_payment has in-flight creation attempt (no sessionId yet)', async () => {
    const { trx } = makeTrxMock({
      showtimeRow: { id: SHOWTIME_ID, starts_at: '2026-12-26T15:00:00.000Z' },
      bookingRow: {
        id: BOOKING_ID,
        status: 'pending_payment',
        payment_attempt_count: 1,
        payment_session_id: null,
        payment_session_status: null,
        expires_at: '2026-12-26T12:15:00.000Z',
      },
    });
    const conn = vi.fn(() => ({
      select: () => ({ where: () => ({ first: async () => ({ id: BOOKING_ID, showtime_id: SHOWTIME_ID }) }) }),
    }));
    conn.transaction = async (cb) => cb(trx);

    const model = createBookingModel(conn);
    await expect(
      model.adminCancelBooking({ bookingId: BOOKING_ID, adminUserId: ADMIN_ID, reason: 'Hủy thử' }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'PAYMENT_SESSION_ACTIVE' });
  });

  it('allows admin cancel of pending_payment when payment session already failed without sending email', async () => {
    const detailRow = {
      bookingId: BOOKING_ID,
      bookingCode: 'ADM202688',
      userId: null,
      status: 'cancelled',
      seatSubtotal: 95000,
      comboSubtotal: 0,
      totalAmount: 95000,
      paymentAttemptCount: 1,
      paymentSessionId: 'bbbbbbbb-1111-4111-8111-bbbbbbbbbbbb',
      paymentSessionStatus: 'failed',
      expiresAt: '2026-12-26T12:15:00.000Z',
      cancelledAt: '2026-12-26T12:00:00.000Z',
      checkedInAt: null,
      createdAt: '2026-12-26T11:55:00.000Z',
      guestName: 'Khách Lẻ',
      guestEmail: 'guest@example.com',
      guestPhone: '0909876543',
      userFullName: null,
      userEmail: null,
      userPhone: null,
      showtimeId: SHOWTIME_ID,
      startsAt: '2026-12-26T15:00:00.000Z',
      format: '2D',
      movieId: MOVIE_ID,
      movieTitle: 'Đào, Phở và Piano',
      cinemaId: CINEMA_A,
      cinemaName: 'CineVN Quận 1',
      screenId: SCREEN_ID,
      screenName: 'Phòng 1',
    };
    const { trx } = makeTrxMock({
      showtimeRow: { id: SHOWTIME_ID, starts_at: '2026-12-26T15:00:00.000Z' },
      bookingRow: {
        id: BOOKING_ID,
        status: 'pending_payment',
        payment_attempt_count: 1,
        payment_session_id: 'bbbbbbbb-1111-4111-8111-bbbbbbbbbbbb',
        payment_session_status: 'failed',
        expires_at: '2026-12-26T12:15:00.000Z',
      },
      updatedBooking: { id: BOOKING_ID, status: 'cancelled' },
      detailRow,
    });
    const conn = vi.fn(() => ({
      select: () => ({ where: () => ({ first: async () => ({ id: BOOKING_ID, showtime_id: SHOWTIME_ID }) }) }),
    }));
    conn.transaction = async (cb) => cb(trx);

    const notificationClient = {
      enqueueBookingCancelled: vi.fn(() => ({ promise: Promise.resolve() })),
    };

    const model = createBookingModel(conn);
    const res = await model.adminCancelBooking({
      bookingId: BOOKING_ID,
      adminUserId: ADMIN_ID,
      reason: 'Khách báo không thanh toán nữa',
      notificationClient,
    });

    expect(res.status).toBe('cancelled');
    expect(notificationClient.enqueueBookingCancelled).not.toHaveBeenCalled();
  });

  it('blocks admin cancel with SHOWTIME_ALREADY_STARTED and BOOKING_NOT_CANCELLABLE', async () => {
    const connFactory = (trx) => {
      const conn = vi.fn(() => ({
        select: () => ({ where: () => ({ first: async () => ({ id: BOOKING_ID, showtime_id: SHOWTIME_ID }) }) }),
      }));
      conn.transaction = async (cb) => cb(trx);
      return conn;
    };

    const startedMock = makeTrxMock({
      showtimeRow: { id: SHOWTIME_ID, starts_at: '2026-12-26T11:59:00.000Z' },
      bookingRow: { id: BOOKING_ID, status: 'confirmed' },
    });
    await expect(
      createBookingModel(connFactory(startedMock.trx)).adminCancelBooking({
        bookingId: BOOKING_ID,
        adminUserId: ADMIN_ID,
        reason: 'Hủy muộn',
      }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'SHOWTIME_ALREADY_STARTED' });

    const checkedInMock = makeTrxMock({
      showtimeRow: { id: SHOWTIME_ID, starts_at: '2026-12-26T15:00:00.000Z' },
      bookingRow: { id: BOOKING_ID, status: 'checked_in' },
    });
    await expect(
      createBookingModel(connFactory(checkedInMock.trx)).adminCancelBooking({
        bookingId: BOOKING_ID,
        adminUserId: ADMIN_ID,
        reason: 'Hủy vé đã soát',
      }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'BOOKING_NOT_CANCELLABLE' });
  });
});
