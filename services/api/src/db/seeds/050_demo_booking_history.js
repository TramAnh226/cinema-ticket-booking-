import { calculateSeatPrice, getVietnamDayType } from '@cinema/shared';
import { assertDemoSeedAllowed } from '../fixtures/demo-seed-guard.js';

const CASES = [
  {
    code: 'DEMO1001',
    cinema: 'cinema-demo-quan-1',
    customer: 'customer1',
    days: -2,
    status: 'checked_in',
    format: '2D',
  },
  {
    code: 'DEMO1002',
    cinema: 'cinema-demo-quan-1',
    customer: 'customer1',
    days: -1,
    status: 'cancelled',
    format: '3D',
  },
  {
    code: 'DEMO1003',
    cinema: 'cinema-demo-quan-1',
    customer: 'customer1',
    days: 1,
    status: 'confirmed',
    format: 'IMAX',
  },
  {
    code: 'DEMO1004',
    cinema: 'cinema-demo-thu-duc',
    customer: 'customer2',
    days: -2,
    status: 'checked_in',
    format: '3D',
  },
  {
    code: 'DEMO1005',
    cinema: 'cinema-demo-thu-duc',
    customer: 'customer2',
    days: -1,
    status: 'expired',
    format: '2D',
  },
  {
    code: 'DEMO1006',
    cinema: 'cinema-demo-thu-duc',
    customer: 'customer2',
    days: 1,
    status: 'confirmed',
    format: '2D',
  },
];

function showtimeStart(now, days) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Ho_Chi_Minh',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    })
      .formatToParts(now)
      .map(({ type, value }) => [type, value]),
  );
  const date = new Date(`${parts.year}-${parts.month}-${parts.day}T10:00:00+07:00`);
  date.setUTCDate(date.getUTCDate() + days);
  return date;
}

export async function seed(knex) {
  assertDemoSeedAllowed();
  const now = new Date();
  await knex.transaction(async (trx) => {
    // Serialize reruns before checking stable booking codes; never reset operator edits.
    const customers = await trx('users')
      .whereIn('email', ['customer1@demo.cinema.local', 'customer2@demo.cinema.local'])
      .orderBy('email')
      .forUpdate();
    const existingCodes = new Set(
      (
        await trx('bookings')
          .whereIn(
            'booking_code',
            CASES.map((item) => item.code),
          )
          .select('booking_code')
      ).map((row) => row.booking_code),
    );
    const pending = CASES.map((item, index) => ({ ...item, movieIndex: index })).filter(
      (item) => !existingCodes.has(item.code),
    );
    if (!pending.length) return;
    for (const name of new Set(pending.map((item) => item.customer))) {
      if (
        !customers.some(
          (u) => u.email === `${name}@demo.cinema.local` && u.role === 'customer' && u.is_active,
        )
      ) {
        throw new Error(`Missing active demo customer ${name}; run 040_demo_users first`);
      }
    }
    const movies = await trx('movies').where({ status: 'now_showing' }).orderBy('slug');
    const combo = await trx('combos').where({ slug: 'combo-solo', is_active: true }).first();
    if (!movies.length || !combo)
      throw new Error('Missing demo movies/combo; run 010 and 020 first');

    for (const item of pending) {
      const cinema = await trx('cinemas').where({ slug: item.cinema, is_active: true }).first();
      if (!cinema) throw new Error(`Missing active demo cinema ${item.cinema}`);
      const screen = await trx('screens')
        .where({ cinema_id: cinema.id, name: 'Screen 1', is_active: true })
        .forUpdate()
        .first();
      if (!screen) throw new Error(`Missing active Screen 1 in ${item.cinema}`);
      const movie = movies[item.movieIndex % movies.length];
      const startsAt = showtimeStart(now, item.days);
      const endsAt = new Date(startsAt.getTime() + Number(movie.duration_minutes) * 60_000);
      const overlap = await trx('showtimes')
        .where({ screen_id: screen.id })
        .where('starts_at', '<', endsAt)
        .where('ends_at', '>', startsAt)
        .first();
      // Do not attach synthetic bookings to an operator's screening or move it.
      if (overlap) throw new Error(`Demo slot overlaps an existing showtime for ${item.code}`);
      const seat = await trx('seats')
        .where({ screen_id: screen.id, row_label: 'A', col_number: 1, is_active: true })
        .first();
      const pricing = await trx('pricing_rules')
        .where({ format: item.format, day_type: getVietnamDayType(startsAt) })
        .first();
      if (!seat || !pricing) throw new Error(`Missing demo seat/pricing for ${item.code}`);
      const seatPrice = calculateSeatPrice({
        seatType: seat.seat_type,
        basePrice: pricing.base_price,
        formatSurcharge: pricing.format_surcharge,
        vipMultiplier: pricing.vip_multiplier,
        coupleMultiplier: pricing.couple_multiplier,
      });
      const paid = item.status !== 'expired';
      const active = ['confirmed', 'checked_in'].includes(item.status);
      const createdAt = new Date(Math.min(now.getTime(), startsAt.getTime() - 24 * 60 * 60_000));
      const user = customers.find((u) => u.email === `${item.customer}@demo.cinema.local`);
      const [showtime] = await trx('showtimes')
        .insert({
          movie_id: movie.id,
          screen_id: screen.id,
          format: item.format,
          starts_at: startsAt,
          ends_at: endsAt,
          status: item.days < 0 ? 'completed' : 'on_sale',
        })
        .returning('id');
      const [hold] = await trx('seat_holds')
        .insert({
          showtime_id: showtime.id,
          user_id: user.id,
          status: 'consumed',
          created_at: createdAt,
          expires_at: new Date(createdAt.getTime() + 300_000),
        })
        .returning('id');
      const [booking] = await trx('bookings')
        .insert({
          booking_code: item.code,
          user_id: user.id,
          showtime_id: showtime.id,
          hold_id: hold.id,
          status: item.status,
          seat_subtotal: seatPrice,
          combo_subtotal: Number(combo.price),
          total_amount: seatPrice + Number(combo.price),
          payment_attempt_count: 1,
          payment_session_status: paid ? 'succeeded' : 'expired',
          created_at: createdAt,
          updated_at: item.status === 'checked_in' ? startsAt : createdAt,
          checked_in_at: item.status === 'checked_in' ? startsAt : null,
          cancelled_at: item.status === 'cancelled' ? createdAt : null,
          expires_at: new Date(createdAt.getTime() + 600_000),
        })
        .returning('id');
      await trx('seat_holds').where({ id: hold.id }).update({ booking_id: booking.id });
      await trx('booking_seats').insert({
        booking_id: booking.id,
        showtime_id: showtime.id,
        seat_id: seat.id,
        seat_price: seatPrice,
        active,
      });
      await trx('booking_combos').insert({
        booking_id: booking.id,
        combo_id: combo.id,
        quantity: 1,
        unit_price: combo.price,
      });
    }
  });
}
