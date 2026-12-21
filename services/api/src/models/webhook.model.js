import { BOOKING_STATUSES } from '@cinema/shared';
import { db } from '../db/knex.js';

let bookingHelpersPromise;

async function loadBookingHelpers() {
  if (!bookingHelpersPromise) {
    bookingHelpersPromise = import('./booking.model.js').catch(() => null);
  }
  return bookingHelpersPromise;
}

async function markPendingPaymentSessionStatus(
  trx,
  { bookingId, sessionId = null, sessionStatus, now },
) {
  if (!bookingId) return null;

  const hasSessionStatusCol = await trx.schema.hasColumn('bookings', 'payment_session_status');
  if (!hasSessionStatusCol) {
    return null;
  }

  const query = trx('bookings').where({
    id: bookingId,
    status: BOOKING_STATUSES.PENDING_PAYMENT,
  });

  if (sessionId) {
    query.where((builder) => {
      builder.where('payment_session_id', sessionId).orWhereNull('payment_session_id');
    });
  }

  const [updated] = await query
    .update({
      payment_session_status: sessionStatus,
      payment_url: null,
      payment_expires_at: null,
      updated_at: now,
    })
    .returning('*');

  return updated || null;
}

export function createKnexWebhookModel(
  knex = db,
  {
    applyBookingTransition,
    markBookingPaymentSessionFailed,
    markBookingPaymentSessionExpired,
  } = {},
) {
  return {
    async withTransaction(fn) {
      return knex.transaction(fn);
    },

    async hasProcessedEvent(trx, eventId) {
      const row = await trx('processed_webhook_events').where({ event_id: eventId }).first();
      return Boolean(row);
    },

    async markEventProcessed(trx, eventId) {
      const [inserted] = await trx('processed_webhook_events')
        .insert({ event_id: eventId })
        .onConflict('event_id')
        .ignore()
        .returning('event_id');
      return Boolean(inserted);
    },

    async findBookingByIdForUpdate(trx, bookingId) {
      const row = await trx('bookings').where({ id: bookingId }).forUpdate().first();
      if (!row) return null;
      return {
        id: row.id,
        bookingCode: row.booking_code,
        status: row.status,
        totalAmount: Number(row.total_amount),
        currency: row.currency || 'VND',
        paymentSessionId: row.payment_session_id ?? null,
        paymentSessionStatus: row.payment_session_status ?? null,
        userId: row.user_id ?? null,
        showtimeId: row.showtime_id,
        guestName: row.guest_name ?? null,
        guestEmail: row.guest_email ?? null,
      };
    },

    async transitionBooking(trx, { bookingId, to, actor, sessionId, occurredAt }) {
      const now = occurredAt ? new Date(occurredAt) : new Date();
      const transitionFn =
        typeof applyBookingTransition === 'function'
          ? applyBookingTransition
          : (await loadBookingHelpers())?.applyBookingTransition;

      const updated =
        typeof transitionFn === 'function'
          ? await transitionFn(trx, { bookingId, to, actor, now })
          : await (async () => {
              const [fallbackUpdated] = await trx('bookings')
                .where({ id: bookingId, status: BOOKING_STATUSES.PENDING_PAYMENT })
                .update({
                  status: to,
                  updated_at: now,
                })
                .returning('*');

              if (
                fallbackUpdated &&
                (to === BOOKING_STATUSES.EXPIRED || to === BOOKING_STATUSES.CANCELLED)
              ) {
                const hasActiveCol = await trx.schema.hasColumn('booking_seats', 'active');
                if (hasActiveCol) {
                  await trx('booking_seats')
                    .where({ booking_id: bookingId })
                    .update({ active: false });
                }
              }

              return fallbackUpdated || null;
            })();

      if (updated) {
        const nextSessionStatus =
          to === BOOKING_STATUSES.CONFIRMED
            ? 'succeeded'
            : to === BOOKING_STATUSES.EXPIRED
              ? 'expired'
              : null;

        if (nextSessionStatus) {
          const hasSessionStatusCol = await trx.schema.hasColumn(
            'bookings',
            'payment_session_status',
          );
          if (hasSessionStatusCol) {
            const sessionUpdate = trx('bookings').where({ id: bookingId });
            if (sessionId) {
              sessionUpdate.where((builder) => {
                builder.where('payment_session_id', sessionId).orWhereNull('payment_session_id');
              });
            }
            await sessionUpdate.update({
              payment_session_status: nextSessionStatus,
              ...(sessionId && !updated.payment_session_id
                ? { payment_session_id: sessionId }
                : {}),
              updated_at: now,
            });
          }
        }
      }

      return updated;
    },

    async markPaymentSessionFailed(trx, { bookingId, sessionId = null, occurredAt } = {}) {
      const now = occurredAt ? new Date(occurredAt) : new Date();
      const markFailedFn =
        typeof markBookingPaymentSessionFailed === 'function'
          ? markBookingPaymentSessionFailed
          : (await loadBookingHelpers())?.markBookingPaymentSessionFailed;

      if (typeof markFailedFn === 'function') {
        return markFailedFn(trx, { bookingId, sessionId, now });
      }

      return markPendingPaymentSessionStatus(trx, {
        bookingId,
        sessionId,
        sessionStatus: 'failed',
        now,
      });
    },

    async markPaymentSessionExpired(trx, { bookingId, sessionId = null, occurredAt } = {}) {
      const now = occurredAt ? new Date(occurredAt) : new Date();
      const markExpiredFn =
        typeof markBookingPaymentSessionExpired === 'function'
          ? markBookingPaymentSessionExpired
          : (await loadBookingHelpers())?.markBookingPaymentSessionExpired;

      if (typeof markExpiredFn === 'function') {
        return markExpiredFn(trx, { bookingId, sessionId, now });
      }

      return markPendingPaymentSessionStatus(trx, {
        bookingId,
        sessionId,
        sessionStatus: 'expired',
        now,
      });
    },

    async getTicketNotificationData(trx, bookingId) {
      const booking = await trx('bookings as b')
        .leftJoin('users as u', 'u.id', 'b.user_id')
        .leftJoin('showtimes as st', 'st.id', 'b.showtime_id')
        .leftJoin('movies as m', 'm.id', 'st.movie_id')
        .leftJoin('screens as sc', 'sc.id', 'st.screen_id')
        .leftJoin('cinemas as c', 'c.id', 'sc.cinema_id')
        .where('b.id', bookingId)
        .select(
          'b.id as booking_id',
          'b.booking_code',
          'b.total_amount',
          'b.guest_name',
          'b.guest_email',
          'u.full_name as user_full_name',
          'u.email as user_email',
          'm.title as movie_title',
          'c.name as cinema_name',
          'sc.name as screen_name',
          'st.starts_at',
        )
        .first();

      if (!booking) return null;
      const to = booking.guest_email || booking.user_email;
      if (!to) return null;

      const seatRows = await trx('booking_seats as bs')
        .join('seats as s', 's.id', 'bs.seat_id')
        .where('bs.booking_id', bookingId)
        .orderBy('s.row_label', 'asc')
        .orderBy('s.col_number', 'asc')
        .select('s.row_label', 's.col_number');

      const comboRows = await trx('booking_combos as bc')
        .join('combos as cb', 'cb.id', 'bc.combo_id')
        .where('bc.booking_id', bookingId)
        .select('cb.name', 'bc.quantity');

      return {
        bookingId: booking.booking_id,
        to,
        data: {
          fullName: booking.guest_name || booking.user_full_name || 'Quý khách',
          bookingCode: booking.booking_code,
          movieTitle: booking.movie_title || '',
          cinemaName: booking.cinema_name || '',
          screenName: booking.screen_name || '',
          startsAt: booking.starts_at ? new Date(booking.starts_at).toISOString() : '',
          seats: seatRows.map((s) => `${s.row_label}${s.col_number}`),
          combos: comboRows.map((c) => ({ name: c.name, quantity: Number(c.quantity) })),
          totalAmount: Number(booking.total_amount),
          qrPayload: booking.booking_code,
        },
      };
    },
  };
}
