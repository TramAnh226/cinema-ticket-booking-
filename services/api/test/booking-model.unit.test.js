import { describe, expect, it, vi } from 'vitest';
import {
  BOOKING_CODE_ALPHABET,
  BOOKING_CODE_LENGTH,
  BOOKING_STATUSES,
} from '@cinema/shared';
import {
  applyBookingTransition,
  createBookingModel,
  generateBookingCode,
  markBookingPaymentSessionFailed,
  matchesGuestBookingContact,
} from '../src/models/booking.model.js';

function createQueryChain(outcome) {
  const resolveOutcome = () => {
    if (outcome && typeof outcome === 'object' && '__throw' in outcome) {
      return Promise.reject(outcome.__throw);
    }
    return Promise.resolve(outcome);
  };

  const chain = {
    join: vi.fn(() => chain),
    leftJoin: vi.fn(() => chain),
    select: vi.fn(() => chain),
    where: vi.fn((arg) => {
      if (typeof arg === 'function') {
        arg({
          where: vi.fn(() => ({ orWhereNull: vi.fn() })),
          orWhereNull: vi.fn(),
        });
      }
      return chain;
    }),
    whereIn: vi.fn(() => chain),
    whereNull: vi.fn(() => chain),
    whereNotNull: vi.fn(() => chain),
    modify: vi.fn((fn) => {
      fn(chain);
      return chain;
    }),
    count: vi.fn(() => chain),
    orderBy: vi.fn(() => chain),
    limit: vi.fn(() => chain),
    offset: vi.fn(() => chain),
    forUpdate: vi.fn(() => chain),
    insert: vi.fn(() => chain),
    update: vi.fn(() => chain),
    delete: vi.fn(() => resolveOutcome()),
    returning: vi.fn(() => resolveOutcome()),
    first: vi.fn(() => resolveOutcome()),
    then(onFulfilled, onRejected) {
      return resolveOutcome().then(onFulfilled, onRejected);
    },
  };
  return chain;
}

function createSequencedConnection(outcomes, { now = new Date('2026-12-20T08:00:00.000Z') } = {}) {
  const queue = [...outcomes];
  const createdChains = [];
  const fn = vi.fn((table) => {
    const chain = createQueryChain(queue.shift());
    createdChains.push({ table, chain });
    return chain;
  });
  fn.fn = { now: vi.fn(() => now) };
  fn.raw = vi.fn((sql) => {
    if (typeof sql === 'string' && sql.includes('statement_timestamp')) {
      return Promise.resolve({ rows: [{ now }] });
    }
    return sql;
  });
  fn.transaction = vi.fn(async (callback) => callback(fn));
  fn.createdChains = createdChains;
  return fn;
}

const BOOKING_ID = '11111111-1111-4111-8111-111111111111';
const HOLD_ID = '22222222-2222-4222-8222-222222222222';
const SHOWTIME_ID = '33333333-3333-4333-8333-333333333333';
const USER_ID = '44444444-4444-4444-8444-444444444444';
const SEAT_ID = '55555555-5555-4555-8555-555555555555';
const COMBO_ID = '66666666-6666-4666-8666-666666666666';
const CINEMA_ID = '77777777-7777-4777-8777-777777777777';
const SCREEN_ID = '88888888-8888-4888-8888-888888888888';
const MOVIE_ID = '99999999-9999-4999-8999-999999999999';

const NOW = new Date('2026-12-20T08:00:00.000Z');
const FUTURE_SHOWTIME = new Date('2026-12-21T13:00:00.000Z');
const FUTURE_END = new Date('2026-12-21T15:00:00.000Z');
const FUTURE_EXPIRY = new Date('2026-12-20T08:10:00.000Z');

function makeDetailRow(overrides = {}) {
  return {
    bookingId: BOOKING_ID,
    bookingCode: 'K7M4Q9XT2P',
    userId: USER_ID,
    status: BOOKING_STATUSES.CONFIRMED,
    seatSubtotal: '75000',
    comboSubtotal: '65000',
    totalAmount: '140000',
    paymentSessionId: 'sess-1',
    paymentSessionStatus: 'succeeded',
    paymentUrl: 'http://localhost:4001/pay/sess-1',
    paymentExpiresAt: FUTURE_EXPIRY,
    expiresAt: FUTURE_EXPIRY,
    cancelledAt: null,
    checkedInAt: null,
    createdAt: NOW,
    guestName: null,
    guestEmail: null,
    guestPhone: null,
    userFullName: 'Nguyễn Văn An',
    userEmail: 'an@example.com',
    userPhone: '0901234567',
    showtimeId: SHOWTIME_ID,
    startsAt: FUTURE_SHOWTIME,
    endsAt: FUTURE_END,
    format: '2D',
    movieId: MOVIE_ID,
    movieTitle: 'Phim Test',
    posterUrl: 'https://example.com/poster.jpg',
    cinemaId: CINEMA_ID,
    cinemaName: 'Rạp Quận 1',
    cinemaAddress: '123 Lê Lợi',
    screenId: SCREEN_ID,
    screenName: 'Phòng 1',
    ...overrides,
  };
}

describe('booking.model pure helpers', () => {
  it('generates booking codes with valid length and alphabet', () => {
    const code = generateBookingCode();
    expect(code).toHaveLength(BOOKING_CODE_LENGTH);
    for (const ch of code) {
      expect(BOOKING_CODE_ALPHABET).toContain(ch);
    }
  });

  it('matches guest booking contact by email (case-insensitive) or phone only for guest bookings', () => {
    const guestBooking = {
      user_id: null,
      guest_email: 'Guest@Example.com',
      guest_phone: '0901234567',
    };
    expect(matchesGuestBookingContact(guestBooking, ' guest@example.com ')).toBe(true);
    expect(matchesGuestBookingContact(guestBooking, '0901234567')).toBe(true);
    expect(matchesGuestBookingContact(guestBooking, 'other@example.com')).toBe(false);
    expect(matchesGuestBookingContact(guestBooking, '')).toBe(false);
    expect(matchesGuestBookingContact({ ...guestBooking, user_id: USER_ID }, 'guest@example.com')).toBe(false);
  });

  it('handles markBookingPaymentSessionFailed and applyBookingTransition edge cases', async () => {
    const conn = createSequencedConnection([[{ id: BOOKING_ID, payment_session_status: 'failed' }]]);
    expect(await markBookingPaymentSessionFailed(conn, { bookingId: null })).toBeNull();
    expect(
      await markBookingPaymentSessionFailed(conn, { bookingId: BOOKING_ID, sessionId: 'sess-1', now: NOW }),
    ).toEqual({ id: BOOKING_ID, payment_session_status: 'failed' });

    const transitionConn = createSequencedConnection([
      [{ id: BOOKING_ID, status: BOOKING_STATUSES.CHECKED_IN }],
    ]);
    expect(
      await applyBookingTransition(transitionConn, { bookingId: '', to: BOOKING_STATUSES.CANCELLED }),
    ).toBeNull();
    expect(
      await applyBookingTransition(transitionConn, {
        bookingId: BOOKING_ID,
        to: BOOKING_STATUSES.CHECKED_IN,
        allowedFromStatuses: [BOOKING_STATUSES.EXPIRED],
      }),
    ).toBeNull();
    expect(
      await applyBookingTransition(transitionConn, {
        bookingId: BOOKING_ID,
        to: BOOKING_STATUSES.CHECKED_IN,
        actor: 'staff',
        now: NOW,
      }),
    ).toEqual({ id: BOOKING_ID, status: BOOKING_STATUSES.CHECKED_IN });
  });
});

describe('createBookingModel staff helpers', () => {
  it('supports staff lookup, showtime cinema scope, upcoming showtimes, audience and check-in', async () => {
    const conn = createSequencedConnection([
      undefined,
      {
        bookingId: BOOKING_ID,
        bookingCode: 'K7M4Q9XT2P',
        status: BOOKING_STATUSES.CONFIRMED,
        checkedInAt: null,
        showtimeId: SHOWTIME_ID,
        cinemaId: CINEMA_ID,
        cinemaName: 'Rạp Q1',
        screenName: 'Phòng 1',
        movieTitle: 'Phim Test',
        startsAt: FUTURE_SHOWTIME,
        format: '2D',
        customerName: 'Nguyễn An',
      },
      [{ rowLabel: 'A', colNumber: '1' }],
      { cinemaId: CINEMA_ID },
      undefined,
      [], // unused query created before empty cinemaIds early return
      [
        {
          showtimeId: SHOWTIME_ID,
          startsAt: FUTURE_SHOWTIME,
          format: '2D',
          cinemaId: CINEMA_ID,
          cinemaName: 'Rạp Q1',
          screenName: 'Phòng 1',
          movieTitle: 'Phim Test',
        },
      ],
      undefined,
      {
        showtimeId: SHOWTIME_ID,
        startsAt: FUTURE_SHOWTIME,
        format: '2D',
        cinemaId: CINEMA_ID,
        cinemaName: 'Rạp Q1',
        screenName: 'Phòng 1',
        movieTitle: 'Phim Test',
      },
      [
        {
          bookingId: BOOKING_ID,
          bookingCode: 'K7M4Q9XT2P',
          status: BOOKING_STATUSES.CONFIRMED,
          checkedInAt: null,
          customerName: 'Nguyễn An',
        },
      ],
      [{ bookingId: BOOKING_ID, rowLabel: 'A', colNumber: 1 }],
      [], // checkInBooking failed transition
      [{ id: BOOKING_ID, status: BOOKING_STATUSES.CHECKED_IN }], // checkInBooking succeeded
      makeDetailRow({ status: BOOKING_STATUSES.CHECKED_IN, checkedInAt: NOW }),
      [{ id: SEAT_ID, rowLabel: 'A', colNumber: 1, seatType: 'normal', seatPrice: 75000 }],
      [],
    ]);

    const model = createBookingModel(conn);

    expect(await model.findBookingByCodeForStaff('missing')).toBeNull();
    const staffBooking = await model.findBookingByCodeForStaff(' k7m4q9xt2p ');
    expect(staffBooking.seats).toEqual([{ rowLabel: 'A', colNumber: 1, label: 'A1' }]);

    expect(await model.findCinemaIdForShowtime(SHOWTIME_ID)).toBe(CINEMA_ID);
    expect(await model.findCinemaIdForShowtime(SHOWTIME_ID)).toBeNull();

    expect(await model.listUpcomingShowtimesForStaff([])).toEqual([]);
    const upcoming = await model.listUpcomingShowtimesForStaff([CINEMA_ID]);
    expect(upcoming).toHaveLength(1);

    expect(await model.listShowtimeAudienceForStaff(SHOWTIME_ID)).toBeNull();
    const audienceStart = conn.createdChains.length;
    const audience = await model.listShowtimeAudienceForStaff(SHOWTIME_ID);
    expect(audience.audience[0].seats).toEqual(['A1']);
    const [audienceShowtimeChain, audienceBookingsChain, audienceSeatsChain] = conn.createdChains
      .slice(audienceStart)
      .map((entry) => entry.chain);
    expect(audienceShowtimeChain.where).toHaveBeenCalledWith('st.id', SHOWTIME_ID);
    expect(audienceBookingsChain.where).toHaveBeenCalledWith('b.showtime_id', SHOWTIME_ID);
    expect(audienceBookingsChain.whereIn).toHaveBeenCalledWith('b.status', [
      BOOKING_STATUSES.CONFIRMED,
      BOOKING_STATUSES.CHECKED_IN,
    ]);
    expect(audienceSeatsChain.whereIn).toHaveBeenCalledWith('bs.booking_id', [BOOKING_ID]);
    expect(audienceSeatsChain.where).toHaveBeenCalledWith('bs.active', true);

    expect(await model.checkInBooking({ bookingId: BOOKING_ID })).toBeNull();
    const checkInStart = conn.createdChains.length;
    const checkedIn = await model.checkInBooking({ bookingId: BOOKING_ID, actor: 'staff-1' });
    expect(checkedIn).toMatchObject({
      bookingId: BOOKING_ID,
      status: BOOKING_STATUSES.CHECKED_IN,
      seats: ['A1'],
      qrPayload: 'K7M4Q9XT2P',
    });
    const checkInUpdateChain = conn.createdChains[checkInStart].chain;
    expect(checkInUpdateChain.where).toHaveBeenCalledWith({ id: BOOKING_ID });
    expect(checkInUpdateChain.whereIn).toHaveBeenCalledWith('status', [BOOKING_STATUSES.CONFIRMED]);
    expect(checkInUpdateChain.update).toHaveBeenCalledWith(
      expect.objectContaining({
        status: BOOKING_STATUSES.CHECKED_IN,
        checked_in_at: expect.any(Date),
        updated_at: expect.any(Date),
      }),
    );
  });
});

describe('createBookingModel.createBookingFromHold', () => {
  const customerActor = { type: 'customer', userId: USER_ID };
  const guestActor = { type: 'guest', guestTokenHash: 'guest-hash' };
  const baseShowtime = {
    id: SHOWTIME_ID,
    screen_id: SCREEN_ID,
    status: 'on_sale',
    format: '2D',
    starts_at: FUTURE_SHOWTIME,
  };
  const baseHold = {
    id: HOLD_ID,
    showtime_id: SHOWTIME_ID,
    user_id: USER_ID,
    guest_token_hash: null,
    status: 'active',
    expires_at: FUTURE_EXPIRY,
  };
  const baseVenue = { screenActive: true, cinemaActive: true };
  const baseSeats = [{ id: SEAT_ID, seatType: 'normal', isActive: true }];
  const basePricing = {
    basePrice: '75000',
    formatSurcharge: '0',
    vipMultiplier: '1.25',
    coupleMultiplier: '2.10',
  };

  it('rejects guest without guest details and invalid/expired hold/showtime/pricing/combo/price states', async () => {
    const modelNoDb = createBookingModel(createSequencedConnection([]));
    await expect(
      modelNoDb.createBookingFromHold({
        actor: guestActor,
        input: { holdId: HOLD_ID, combos: [], expectedTotalAmount: 75000 },
      }),
    ).rejects.toMatchObject({ statusCode: 422, code: 'VALIDATION_ERROR' });

    // Hold missing
    await expect(
      createBookingModel(createSequencedConnection([undefined])).createBookingFromHold({
        actor: customerActor,
        input: { holdId: HOLD_ID, combos: [], expectedTotalAmount: 75000 },
      }),
    ).rejects.toMatchObject({ statusCode: 404, code: 'HOLD_NOT_FOUND' });

    // Hold owned by someone else
    await expect(
      createBookingModel(
        createSequencedConnection([
          { id: HOLD_ID, showtime_id: SHOWTIME_ID },
          baseShowtime,
          { ...baseHold, user_id: 'other-user' },
        ]),
      ).createBookingFromHold({
        actor: customerActor,
        input: { holdId: HOLD_ID, combos: [], expectedTotalAmount: 75000 },
      }),
    ).rejects.toMatchObject({ statusCode: 404, code: 'HOLD_NOT_FOUND' });

    // Consumed hold
    await expect(
      createBookingModel(
        createSequencedConnection([
          { id: HOLD_ID, showtime_id: SHOWTIME_ID },
          baseShowtime,
          { ...baseHold, status: 'consumed' },
        ]),
      ).createBookingFromHold({
        actor: customerActor,
        input: { holdId: HOLD_ID, combos: [], expectedTotalAmount: 75000 },
      }),
    ).rejects.toMatchObject({ statusCode: 404, code: 'HOLD_NOT_FOUND' });

    // Expired hold
    await expect(
      createBookingModel(
        createSequencedConnection([
          { id: HOLD_ID, showtime_id: SHOWTIME_ID },
          baseShowtime,
          { ...baseHold, status: 'expired' },
        ]),
      ).createBookingFromHold({
        actor: customerActor,
        input: { holdId: HOLD_ID, combos: [], expectedTotalAmount: 75000 },
      }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'HOLD_EXPIRED' });

    // Showtime not on sale
    await expect(
      createBookingModel(
        createSequencedConnection([
          { id: HOLD_ID, showtime_id: SHOWTIME_ID },
          { ...baseShowtime, status: 'started' },
          baseHold,
          baseVenue,
        ]),
      ).createBookingFromHold({
        actor: customerActor,
        input: { holdId: HOLD_ID, combos: [], expectedTotalAmount: 75000 },
      }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'SHOWTIME_NOT_ON_SALE' });

    // Missing pricing rule
    await expect(
      createBookingModel(
        createSequencedConnection([
          { id: HOLD_ID, showtime_id: SHOWTIME_ID },
          baseShowtime,
          baseHold,
          baseVenue,
          baseSeats,
          undefined,
        ]),
      ).createBookingFromHold({
        actor: customerActor,
        input: { holdId: HOLD_ID, combos: [], expectedTotalAmount: 75000 },
      }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'PRICE_UNAVAILABLE' });

    // Combo unavailable
    await expect(
      createBookingModel(
        createSequencedConnection([
          { id: HOLD_ID, showtime_id: SHOWTIME_ID },
          baseShowtime,
          baseHold,
          baseVenue,
          baseSeats,
          basePricing,
          [{ id: COMBO_ID, price: 65000, isActive: false }],
        ]),
      ).createBookingFromHold({
        actor: customerActor,
        input: {
          holdId: HOLD_ID,
          combos: [{ comboId: COMBO_ID, quantity: 1 }],
          expectedTotalAmount: 140000,
        },
      }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'COMBO_UNAVAILABLE' });

    // Price changed
    await expect(
      createBookingModel(
        createSequencedConnection([
          { id: HOLD_ID, showtime_id: SHOWTIME_ID },
          baseShowtime,
          baseHold,
          baseVenue,
          baseSeats,
          basePricing,
        ]),
      ).createBookingFromHold({
        actor: customerActor,
        input: { holdId: HOLD_ID, combos: [], expectedTotalAmount: 99999 },
      }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'PRICE_CHANGED' });
  });

  it('creates booking with combos, retries booking_code collision, records idempotency and attaches payment session', async () => {
    const idempotencyRecord = vi.fn().mockResolvedValue(undefined);
    const paymentClient = {
      createSession: vi.fn().mockResolvedValue({
        sessionId: 'sess-99',
        paymentUrl: 'http://localhost:4001/pay/sess-99',
        expiresAt: '2026-12-20T09:00:00.000Z', // later than booking deadline -> capped
      }),
    };

    const conn = createSequencedConnection([
      { id: HOLD_ID, showtime_id: SHOWTIME_ID },
      baseShowtime,
      baseHold,
      baseVenue,
      baseSeats,
      basePricing,
      [{ id: COMBO_ID, price: 65000, isActive: true }],
      { __throw: Object.assign(new Error('dup code'), { code: '23505', constraint: 'bookings_booking_code_unique' }) },
      [{ id: BOOKING_ID, booking_code: 'CODE123456', status: BOOKING_STATUSES.PENDING_PAYMENT }],
      undefined, // booking_seats insert
      undefined, // booking_combos insert
      undefined, // seat_holds update
      undefined, // seat_hold_items delete
      [
        {
          id: BOOKING_ID,
          status: BOOKING_STATUSES.PENDING_PAYMENT,
          payment_url: 'http://localhost:4001/pay/sess-99',
          payment_expires_at: new Date('2026-12-20T08:10:00.000Z'),
        },
      ],
    ]);

    const codes = ['DUPCODE123', 'CODE123456'];
    const model = createBookingModel(conn, {
      bookingCodeGenerator: () => codes.shift(),
    });

    const result = await model.createBookingFromHold({
      actor: customerActor,
      input: {
        holdId: HOLD_ID,
        combos: [{ comboId: COMBO_ID, quantity: 2 }],
        expectedTotalAmount: 205000,
      },
      idempotency: { record: idempotencyRecord },
      paymentClient,
      requestId: 'req-1',
    });

    expect(idempotencyRecord).toHaveBeenCalledTimes(1);
    expect(result).toEqual({
      bookingId: BOOKING_ID,
      bookingCode: 'CODE123456',
      status: BOOKING_STATUSES.PENDING_PAYMENT,
      seatSubtotal: 75000,
      comboSubtotal: 130000,
      totalAmount: 205000,
      paymentUrl: 'http://localhost:4001/pay/sess-99',
      paymentExpiresAt: '2026-12-20T08:10:00.000Z',
    });
  });

  it('handles SEAT_TAKEN conflict and orphaned payment session cleanup', async () => {
    // SEAT_TAKEN 23505
    await expect(
      createBookingModel(
        createSequencedConnection([
          { id: HOLD_ID, showtime_id: SHOWTIME_ID },
          baseShowtime,
          baseHold,
          baseVenue,
          baseSeats,
          basePricing,
          [{ id: BOOKING_ID, booking_code: 'CODE123456', status: BOOKING_STATUSES.PENDING_PAYMENT }],
          { __throw: Object.assign(new Error('seat taken'), { code: '23505' }) },
        ]),
      ).createBookingFromHold({
        actor: customerActor,
        input: { holdId: HOLD_ID, combos: [], expectedTotalAmount: 75000 },
      }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'SEAT_TAKEN' });

    // Orphaned session when conditional update matches 0 rows and booking already cancelled
    const cancelSession = vi.fn().mockRejectedValue(new Error('void unsupported'));
    const conn = createSequencedConnection([
      { id: HOLD_ID, showtime_id: SHOWTIME_ID },
      baseShowtime,
      baseHold,
      baseVenue,
      baseSeats,
      basePricing,
      [{ id: BOOKING_ID, booking_code: 'CODE123456', status: BOOKING_STATUSES.PENDING_PAYMENT }],
      undefined, // booking_seats insert
      undefined, // seat_holds update
      undefined, // seat_hold_items delete
      [], // conditional update returned no rows
      { id: BOOKING_ID, status: BOOKING_STATUSES.CANCELLED, payment_url: null, payment_expires_at: null },
    ]);

    const res = await createBookingModel(conn).createBookingFromHold({
      actor: customerActor,
      input: { holdId: HOLD_ID, combos: [], expectedTotalAmount: 75000 },
      paymentClient: {
        createSession: vi.fn().mockResolvedValue({
          sessionId: 'sess-orphan',
          paymentUrl: 'http://localhost:4001/pay/sess-orphan',
          expiresAt: '2026-12-20T08:10:00.000Z',
        }),
        cancelSession,
      },
      requestId: 'req-orphan',
    });

    expect(cancelSession).toHaveBeenCalledTimes(1);
    expect(res.status).toBe(BOOKING_STATUSES.CANCELLED);
    expect(res.paymentUrl).toBeNull();
  });
});

describe('createBookingModel payment sessions, expiry, lookup, cancel and history', () => {
  const customerActor = { type: 'customer', userId: USER_ID };
  const guestActor = { type: 'guest' };
  const summaryRow = {
    id: BOOKING_ID,
    showtime_id: SHOWTIME_ID,
    user_id: USER_ID,
    guest_email: null,
    guest_phone: null,
  };
  const activeShowtime = { id: SHOWTIME_ID, status: 'on_sale', starts_at: FUTURE_SHOWTIME };

  it('reuses active payment session, creates new session after failure, and handles errors', async () => {
    // Reusable active payment session
    const reuseConn = createSequencedConnection([
      summaryRow,
      activeShowtime,
      {
        id: BOOKING_ID,
        booking_code: 'K7M4Q9XT2P',
        status: BOOKING_STATUSES.PENDING_PAYMENT,
        expires_at: FUTURE_EXPIRY,
        payment_url: 'http://localhost:4001/pay/existing',
        payment_session_status: 'pending',
        payment_expires_at: FUTURE_EXPIRY,
      },
    ]);
    const reused = await createBookingModel(reuseConn).createOrReusePaymentSession({
      bookingId: BOOKING_ID,
      actor: customerActor,
    });
    expect(reused).toEqual({
      created: false,
      data: {
        bookingId: BOOKING_ID,
        paymentUrl: 'http://localhost:4001/pay/existing',
        paymentExpiresAt: FUTURE_EXPIRY.toISOString(),
      },
    });

    // Expired booking -> 409 BOOKING_EXPIRED
    await expect(
      createBookingModel(
        createSequencedConnection([
          summaryRow,
          activeShowtime,
          { id: BOOKING_ID, status: BOOKING_STATUSES.EXPIRED },
        ]),
      ).createOrReusePaymentSession({ bookingId: BOOKING_ID, actor: customerActor }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'BOOKING_EXPIRED' });

    // Confirmed booking -> 409 BOOKING_NOT_PAYABLE
    await expect(
      createBookingModel(
        createSequencedConnection([
          summaryRow,
          activeShowtime,
          { id: BOOKING_ID, status: BOOKING_STATUSES.CONFIRMED },
        ]),
      ).createOrReusePaymentSession({ bookingId: BOOKING_ID, actor: customerActor }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'BOOKING_NOT_PAYABLE' });

    // Failed previous session -> increments attempt and creates new session
    const createConn = createSequencedConnection([
      summaryRow,
      activeShowtime,
      {
        id: BOOKING_ID,
        booking_code: 'K7M4Q9XT2P',
        status: BOOKING_STATUSES.PENDING_PAYMENT,
        total_amount: 140000,
        expires_at: FUTURE_EXPIRY,
        payment_attempt_count: 1,
        payment_session_id: 'old-sess',
        payment_session_status: 'failed',
        payment_url: null,
        payment_expires_at: null,
      },
      undefined, // reset & increment attempt update
      [
        {
          id: BOOKING_ID,
          payment_url: 'http://localhost:4001/pay/new-sess',
          payment_expires_at: FUTURE_EXPIRY,
        },
      ],
    ]);

    const created = await createBookingModel(createConn).createOrReusePaymentSession({
      bookingId: BOOKING_ID,
      actor: customerActor,
      paymentClient: {
        createSession: vi.fn().mockResolvedValue({
          sessionId: 'new-sess',
          paymentUrl: 'http://localhost:4001/pay/new-sess',
          expiresAt: FUTURE_EXPIRY.toISOString(),
        }),
      },
    });
    expect(created.created).toBe(true);
    expect(created.data.paymentUrl).toBe('http://localhost:4001/pay/new-sess');

    // Payment service unavailable -> 502
    await expect(
      createBookingModel(
        createSequencedConnection([
          summaryRow,
          activeShowtime,
          {
            id: BOOKING_ID,
            booking_code: 'K7M4Q9XT2P',
            status: BOOKING_STATUSES.PENDING_PAYMENT,
            total_amount: 140000,
            expires_at: FUTURE_EXPIRY,
            payment_attempt_count: 1,
            payment_session_id: null,
            payment_session_status: null,
            payment_url: null,
            payment_expires_at: null,
          },
        ]),
      ).createOrReusePaymentSession({
        bookingId: BOOKING_ID,
        actor: customerActor,
        paymentClient: { createSession: vi.fn().mockResolvedValue(null) },
      }),
    ).rejects.toMatchObject({ statusCode: 502, code: 'PAYMENT_SERVICE_UNAVAILABLE' });
  });

  it('expires pending bookings in batch and handles empty candidate lists', async () => {
    expect(
      await createBookingModel(createSequencedConnection([[]])).expirePendingBookings({ now: NOW }),
    ).toBe(0);

    const conn = createSequencedConnection([
      [
        { id: BOOKING_ID, showtime_id: SHOWTIME_ID },
        { id: 'booking-2', showtime_id: SHOWTIME_ID },
      ],
      undefined, // lock showtimes
      [{ id: BOOKING_ID }, { id: 'booking-2' }], // locked bookings
      [{ id: BOOKING_ID, status: BOOKING_STATUSES.EXPIRED }],
      undefined, // deactivate booking_seats for booking 1
      [{ id: 'booking-2', status: BOOKING_STATUSES.EXPIRED }],
      undefined, // deactivate booking_seats for booking 2
    ]);

    expect(await createBookingModel(conn).expirePendingBookings({ now: NOW })).toBe(2);
  });

  it('validates lookupBooking PII masking for guest vs unmasked for customer owner', async () => {
    await expect(
      createBookingModel(createSequencedConnection([])).lookupBooking({
        actor: guestActor,
        bookingCode: 'K7M4Q9XT2P',
      }),
    ).rejects.toMatchObject({ statusCode: 422, code: 'VALIDATION_ERROR' });

    await expect(
      createBookingModel(createSequencedConnection([undefined])).lookupBooking({
        actor: customerActor,
        bookingCode: 'K7M4Q9XT2P',
      }),
    ).rejects.toMatchObject({ statusCode: 404, code: 'BOOKING_NOT_FOUND' });

    // Guest lookup -> masked PII
    const guestLookupConn = createSequencedConnection([
      { id: BOOKING_ID, user_id: null, guest_email: 'guest@example.com', guest_phone: '0901234567' },
      makeDetailRow({
        userId: null,
        guestName: 'Nguyễn An',
        guestEmail: 'guest@example.com',
        guestPhone: '0901234567',
      }),
      [{ id: SEAT_ID, rowLabel: 'A', colNumber: 1, seatType: 'normal', seatPrice: 75000 }],
      [{ comboId: COMBO_ID, name: 'Combo Solo', quantity: 1, unitPrice: 65000 }],
    ]);
    const guestDetail = await createBookingModel(guestLookupConn).lookupBooking({
      actor: guestActor,
      bookingCode: 'k7m4q9xt2p',
      contact: 'GUEST@example.com',
    });
    expect(guestDetail.customer).toEqual({
      fullName: 'Ng*** A*',
      email: 'gu***@example.com',
      phone: '090***4567',
    });

    // Customer owner lookup -> unmasked PII
    const ownerLookupConn = createSequencedConnection([
      { id: BOOKING_ID, user_id: USER_ID, guest_email: null, guest_phone: null },
      makeDetailRow(),
      [{ id: SEAT_ID, rowLabel: 'A', colNumber: 1, seatType: 'normal', seatPrice: 75000 }],
      [],
    ]);
    const ownerDetail = await createBookingModel(ownerLookupConn).lookupBooking({
      actor: customerActor,
      bookingCode: 'K7M4Q9XT2P',
    });
    expect(ownerDetail.customer.email).toBe('an@example.com');
  });

  it('enforces cancelBooking policies and dispatches cancellation notifications for confirmed bookings', async () => {
    await expect(
      createBookingModel(createSequencedConnection([])).cancelBooking({
        bookingId: BOOKING_ID,
        actor: guestActor,
      }),
    ).rejects.toMatchObject({ statusCode: 422, code: 'VALIDATION_ERROR' });

    // Already cancelled
    await expect(
      createBookingModel(
        createSequencedConnection([
          summaryRow,
          activeShowtime,
          { id: BOOKING_ID, status: BOOKING_STATUSES.CANCELLED },
        ]),
      ).cancelBooking({ bookingId: BOOKING_ID, actor: customerActor }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'BOOKING_ALREADY_CANCELLED' });

    // Blocking pending payment session
    await expect(
      createBookingModel(
        createSequencedConnection([
          summaryRow,
          activeShowtime,
          {
            id: BOOKING_ID,
            status: BOOKING_STATUSES.PENDING_PAYMENT,
            payment_session_id: 'sess-live',
            payment_session_status: 'pending',
          },
        ]),
      ).cancelBooking({ bookingId: BOOKING_ID, actor: customerActor }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'BOOKING_NOT_CANCELLABLE' });

    // Within 2-hour cutoff
    await expect(
      createBookingModel(
        createSequencedConnection([
          summaryRow,
          { id: SHOWTIME_ID, starts_at: new Date('2026-12-20T09:00:00.000Z') },
          { id: BOOKING_ID, status: BOOKING_STATUSES.CONFIRMED },
        ]),
      ).cancelBooking({ bookingId: BOOKING_ID, actor: customerActor }),
    ).rejects.toMatchObject({ statusCode: 409, code: 'CANCEL_WINDOW_CLOSED' });

    // Confirmed customer cancellation -> dispatches enqueueBookingCancelled
    const enqueueBookingCancelled = vi.fn().mockReturnValue({ promise: Promise.resolve() });
    const cancelConn = createSequencedConnection([
      summaryRow,
      activeShowtime,
      { id: BOOKING_ID, user_id: USER_ID, status: BOOKING_STATUSES.CONFIRMED },
      [{ id: BOOKING_ID, status: BOOKING_STATUSES.CANCELLED, cancelled_at: NOW }],
      undefined, // deactivate booking_seats
      makeDetailRow({ status: BOOKING_STATUSES.CANCELLED, cancelledAt: NOW }),
      [{ id: SEAT_ID, rowLabel: 'A', colNumber: 1, seatType: 'normal', seatPrice: 75000 }],
      [],
      { email: 'an@example.com', full_name: 'Nguyễn Văn An' },
    ]);

    const cancelled = await createBookingModel(cancelConn).cancelBooking({
      bookingId: BOOKING_ID,
      actor: customerActor,
      notificationClient: { enqueueBookingCancelled },
      requestId: 'req-cancel',
    });

    expect(cancelled.status).toBe(BOOKING_STATUSES.CANCELLED);
    expect(enqueueBookingCancelled).toHaveBeenCalledWith(
      expect.objectContaining({
        bookingId: BOOKING_ID,
        to: 'an@example.com',
        requestId: 'req-cancel',
      }),
    );
  });

  it('lists customer bookings with pagination/seat labels and verifies ownership on getCustomerBookingById', async () => {
    const conn = createSequencedConnection([
      [
        {
          bookingId: BOOKING_ID,
          bookingCode: 'K7M4Q9XT2P',
          status: BOOKING_STATUSES.CONFIRMED,
          totalAmount: '150000',
          paymentSessionId: null,
          paymentSessionStatus: null,
          createdAt: NOW,
          expiresAt: null,
          showtimeId: SHOWTIME_ID,
          startsAt: FUTURE_SHOWTIME,
          format: '2D',
          movieTitle: 'Phim Test',
          posterUrl: null,
          cinemaName: 'Rạp Q1',
          screenName: 'Phòng 1',
        },
      ],
      { total: '1' },
      [
        { bookingId: BOOKING_ID, rowLabel: 'A', colNumber: 1 },
        { bookingId: BOOKING_ID, rowLabel: 'A', colNumber: 2 },
      ],
      { id: BOOKING_ID, user_id: 'other-user' },
      { id: BOOKING_ID, user_id: USER_ID },
      makeDetailRow(),
      [{ id: SEAT_ID, rowLabel: 'A', colNumber: 1, seatType: 'normal', seatPrice: 75000 }],
      [],
    ]);

    const model = createBookingModel(conn);
    const history = await model.listCustomerBookings({
      userId: USER_ID,
      page: 1,
      pageSize: 10,
      status: BOOKING_STATUSES.CONFIRMED,
    });
    expect(history.pagination).toEqual({ page: 1, pageSize: 10, total: 1, totalPages: 1 });
    expect(history.data[0].seatLabels).toEqual(['A1', 'A2']);
    expect(history.data[0].seatCount).toBe(2);

    await expect(
      model.getCustomerBookingById({ bookingId: BOOKING_ID, userId: USER_ID }),
    ).rejects.toMatchObject({ statusCode: 404, code: 'BOOKING_NOT_FOUND' });

    const detail = await model.getCustomerBookingById({ bookingId: BOOKING_ID, userId: USER_ID });
    expect(detail.bookingCode).toBe('K7M4Q9XT2P');
  });
});
