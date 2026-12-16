import { describe, expect, it, vi } from 'vitest';
import { BOOKING_STATUSES } from '@cinema/shared';
import {
  applyBookingTransition,
  markBookingPaymentSessionFailed,
} from '../src/models/booking.model.js';

function createTrx(resultRow) {
  const bookingQuery = {
    where: vi.fn().mockReturnThis(),
    whereIn: vi.fn().mockReturnThis(),
    update: vi.fn().mockReturnThis(),
    returning: vi.fn().mockResolvedValue(resultRow ? [resultRow] : []),
  };

  const seatQuery = {
    where: vi.fn().mockReturnThis(),
    update: vi.fn().mockResolvedValue(1),
  };

  const trx = vi.fn((table) => (table === 'bookings' ? bookingQuery : seatQuery));

  return { trx, bookingQuery, seatQuery };
}

describe('applyBookingTransition', () => {
  const now = new Date('2026-12-16T10:00:00.000Z');

  it('allows pending_payment -> confirmed', async () => {
    const row = {
      id: 'booking-1',
      status: BOOKING_STATUSES.CONFIRMED,
    };

    const { trx, bookingQuery, seatQuery } = createTrx(row);

    const result = await applyBookingTransition(trx, {
      bookingId: 'booking-1',
      to: BOOKING_STATUSES.CONFIRMED,
      actor: 'payment',
      now,
    });

    expect(result).toEqual(row);
    expect(bookingQuery.whereIn).toHaveBeenCalledWith('status', [BOOKING_STATUSES.PENDING_PAYMENT]);
    expect(bookingQuery.update).toHaveBeenCalledWith({
      status: BOOKING_STATUSES.CONFIRMED,
      updated_at: now,
    });
    expect(seatQuery.update).not.toHaveBeenCalled();
  });

  it('allows confirmed -> checked_in and records checked_in_at', async () => {
    const row = {
      id: 'booking-1',
      status: BOOKING_STATUSES.CHECKED_IN,
    };

    const { trx, bookingQuery, seatQuery } = createTrx(row);

    const result = await applyBookingTransition(trx, {
      bookingId: 'booking-1',
      to: BOOKING_STATUSES.CHECKED_IN,
      actor: 'staff',
      now,
    });

    expect(result).toEqual(row);
    expect(bookingQuery.whereIn).toHaveBeenCalledWith('status', [BOOKING_STATUSES.CONFIRMED]);
    expect(bookingQuery.update).toHaveBeenCalledWith({
      status: BOOKING_STATUSES.CHECKED_IN,
      updated_at: now,
      checked_in_at: now,
    });
    expect(seatQuery.update).not.toHaveBeenCalled();
  });

  it.each([BOOKING_STATUSES.PENDING_PAYMENT, BOOKING_STATUSES.CONFIRMED])(
    'allows %s -> cancelled and releases active seats',
    async (_fromStatus) => {
      const row = {
        id: 'booking-1',
        status: BOOKING_STATUSES.CANCELLED,
      };

      const { trx, bookingQuery, seatQuery } = createTrx(row);

      const result = await applyBookingTransition(trx, {
        bookingId: 'booking-1',
        to: BOOKING_STATUSES.CANCELLED,
        actor: 'customer',
        now,
      });

      expect(result).toEqual(row);
      expect(bookingQuery.whereIn).toHaveBeenCalledWith('status', [
        BOOKING_STATUSES.PENDING_PAYMENT,
        BOOKING_STATUSES.CONFIRMED,
      ]);
      expect(bookingQuery.update).toHaveBeenCalledWith({
        status: BOOKING_STATUSES.CANCELLED,
        updated_at: now,
        cancelled_at: now,
      });
      expect(seatQuery.where).toHaveBeenCalledWith({
        booking_id: 'booking-1',
        active: true,
      });
      expect(seatQuery.update).toHaveBeenCalledWith({
        active: false,
      });
    },
  );

  it('allows pending_payment -> expired and releases active seats', async () => {
    const row = {
      id: 'booking-1',
      status: BOOKING_STATUSES.EXPIRED,
    };

    const { trx, bookingQuery, seatQuery } = createTrx(row);

    const result = await applyBookingTransition(trx, {
      bookingId: 'booking-1',
      to: BOOKING_STATUSES.EXPIRED,
      actor: 'system',
      now,
    });

    expect(result).toEqual(row);
    expect(bookingQuery.whereIn).toHaveBeenCalledWith('status', [BOOKING_STATUSES.PENDING_PAYMENT]);
    expect(bookingQuery.update).toHaveBeenCalledWith({
      status: BOOKING_STATUSES.EXPIRED,
      updated_at: now,
    });
    expect(seatQuery.where).toHaveBeenCalledWith({
      booking_id: 'booking-1',
      active: true,
    });
    expect(seatQuery.update).toHaveBeenCalledWith({
      active: false,
    });
  });

  it('rejects unsupported target statuses without querying the database', async () => {
    const { trx } = createTrx(null);

    const result = await applyBookingTransition(trx, {
      bookingId: 'booking-1',
      to: BOOKING_STATUSES.PENDING_PAYMENT,
      actor: 'customer',
    });

    expect(result).toBeNull();
    expect(trx).not.toHaveBeenCalled();
  });

  it('rejects missing booking id without querying the database', async () => {
    const { trx } = createTrx(null);

    const result = await applyBookingTransition(trx, {
      to: BOOKING_STATUSES.CONFIRMED,
      actor: 'payment',
    });

    expect(result).toBeNull();
    expect(trx).not.toHaveBeenCalled();
  });

  it('rejects empty actor without querying the database', async () => {
    const { trx } = createTrx(null);

    const result = await applyBookingTransition(trx, {
      bookingId: 'booking-1',
      to: BOOKING_STATUSES.CONFIRMED,
      actor: ' ',
    });

    expect(result).toBeNull();
    expect(trx).not.toHaveBeenCalled();
  });

  it('does not allow allowedFromStatuses to expand permitted transitions', async () => {
    const row = {
      id: 'booking-1',
      status: BOOKING_STATUSES.CHECKED_IN,
    };

    const { trx, bookingQuery } = createTrx(row);

    const result = await applyBookingTransition(trx, {
      bookingId: 'booking-1',
      to: BOOKING_STATUSES.CHECKED_IN,
      actor: 'staff',
      allowedFromStatuses: [BOOKING_STATUSES.PENDING_PAYMENT, BOOKING_STATUSES.CONFIRMED],
    });

    expect(result).toEqual(row);
    expect(bookingQuery.whereIn).toHaveBeenCalledWith('status', [BOOKING_STATUSES.CONFIRMED]);
  });

  it('allows callers to narrow permitted source statuses', async () => {
    const row = {
      id: 'booking-1',
      status: BOOKING_STATUSES.CANCELLED,
    };

    const { trx, bookingQuery } = createTrx(row);

    await applyBookingTransition(trx, {
      bookingId: 'booking-1',
      to: BOOKING_STATUSES.CANCELLED,
      actor: 'customer',
      allowedFromStatuses: [BOOKING_STATUSES.CONFIRMED],
    });

    expect(bookingQuery.whereIn).toHaveBeenCalledWith('status', [BOOKING_STATUSES.CONFIRMED]);
  });

  it('returns null and does not release seats when source status is invalid', async () => {
    const { trx, seatQuery } = createTrx(null);

    const result = await applyBookingTransition(trx, {
      bookingId: 'booking-1',
      to: BOOKING_STATUSES.CHECKED_IN,
      actor: 'staff',
    });

    expect(result).toBeNull();
    expect(seatQuery.update).not.toHaveBeenCalled();
  });

  it('does not query the database when allowed source statuses are incompatible', async () => {
    const { trx } = createTrx(null);

    const result = await applyBookingTransition(trx, {
      bookingId: 'booking-1',
      to: BOOKING_STATUSES.CANCELLED,
      actor: 'customer',
      allowedFromStatuses: [BOOKING_STATUSES.CHECKED_IN],
    });

    expect(result).toBeNull();
    expect(trx).not.toHaveBeenCalled();
  });
});

describe('markBookingPaymentSessionFailed', () => {
  it('marks payment_session_status failed and clears payment_url while keeping pending_payment', async () => {
    const now = new Date('2026-12-17T08:00:00.000Z');
    const row = {
      id: 'booking-1',
      status: BOOKING_STATUSES.PENDING_PAYMENT,
      payment_session_status: 'failed',
      payment_url: null,
      payment_expires_at: null,
    };

    const { trx, bookingQuery } = createTrx(row);
    const result = await markBookingPaymentSessionFailed(trx, {
      bookingId: 'booking-1',
      sessionId: 'session-1',
      now,
    });

    expect(result).toEqual(row);
    expect(bookingQuery.where).toHaveBeenCalledWith({
      id: 'booking-1',
      status: BOOKING_STATUSES.PENDING_PAYMENT,
    });
    expect(bookingQuery.update).toHaveBeenCalledWith({
      payment_session_status: 'failed',
      payment_url: null,
      payment_expires_at: null,
      updated_at: now,
    });
  });

  it('returns null without querying DB when bookingId is missing', async () => {
    const { trx } = createTrx(null);
    const result = await markBookingPaymentSessionFailed(trx, { bookingId: '' });
    expect(result).toBeNull();
    expect(trx).not.toHaveBeenCalled();
  });
});
