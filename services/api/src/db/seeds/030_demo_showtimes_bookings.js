import crypto from 'node:crypto';
import { assertDemoSeedAllowed } from '../fixtures/demo-seed-guard.js';

const DEMO_CINEMA_SLUG = 'cinema-demo-quan-1';
const DEMO_BOOKING_CODE = 'DEMO0001';
const VN_TZ = 'Asia/Ho_Chi_Minh';

function localDateString(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: VN_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function addCalendarDays(dateString, days) {
  const date = new Date(`${dateString}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function nextDateMatching(predicate, { includeToday = false } = {}) {
  const today = localDateString();
  for (let offset = includeToday ? 0 : 1; offset <= 8; offset += 1) {
    const date = addCalendarDays(today, offset);
    const weekday = new Date(`${date}T12:00:00Z`).getUTCDay();
    if (predicate(weekday)) return date;
  }
  throw new Error('Unable to resolve a future demo showtime date');
}

function startsAt(date, time) {
  return new Date(`${date}T${time}:00+07:00`);
}

async function ensureShowtime(knex, { movie, screen, format, date, time }) {
  const start = startsAt(date, time);
  const existing = await knex('showtimes')
    .where({ movie_id: movie.id, screen_id: screen.id, format, starts_at: start })
    .first();
  if (existing) {
    return existing;
  }

  const end = new Date(start.getTime() + Number(movie.duration_minutes) * 60_000);
  const [showtime] = await knex('showtimes').insert({
    movie_id: movie.id,
    screen_id: screen.id,
    format,
    starts_at: start,
    ends_at: end,
    status: 'on_sale',
  }).returning('*');
  return showtime;
}

async function ensureDemoBooking(knex, showtime, screen) {
  const existing = await knex('bookings').where({ booking_code: DEMO_BOOKING_CODE }).first();
  if (existing) return existing;
  // An existing showtime may have been closed or advanced by an operator.
  if (showtime.status !== 'on_sale' || new Date(showtime.starts_at) <= new Date()) return null;

  const seat = await knex('seats as s')
    .select('s.id', 's.seat_type')
    .where({ 's.screen_id': screen.id, 's.row_label': 'A', 's.col_number': 1, 's.is_active': true })
    .whereNotExists(
      knex('booking_seats as bs')
        .select('bs.id')
        .whereRaw('bs.showtime_id = ?', [showtime.id])
        .whereRaw('bs.seat_id = s.id')
        .where('bs.active', true),
    )
    .first();
  if (!seat) throw new Error('No available demo seat A1 for DEMO0001');

  const dayType = ['Sat', 'Sun'].includes(new Intl.DateTimeFormat('en-US', {
    timeZone: VN_TZ,
    weekday: 'short',
  }).format(new Date(showtime.starts_at))) ? 'weekend' : 'weekday';
  const pricing = await knex('pricing_rules')
    .where({ format: showtime.format, day_type: dayType })
    .first();
  if (!pricing) throw new Error(`Missing pricing rule for ${showtime.format}/${dayType}`);

  const multiplier = seat.seat_type === 'vip'
    ? Number(pricing.vip_multiplier)
    : seat.seat_type === 'couple'
      ? Number(pricing.couple_multiplier)
      : 1;
  const seatPrice = Math.round(Number(pricing.base_price) * multiplier + Number(pricing.format_surcharge));

  return knex.transaction(async (trx) => {
    const bookingId = crypto.randomUUID();
    const guestTokenHash = crypto.createHash('sha256').update('demo-guest-DEMO0001').digest('hex');
    const [hold] = await trx('seat_holds').insert({
      showtime_id: showtime.id,
      user_id: null,
      guest_token_hash: guestTokenHash,
      status: 'consumed',
      booking_id: null,
      expires_at: new Date(),
    }).returning(['id']);

    const [booking] = await trx('bookings').insert({
      id: bookingId,
      booking_code: DEMO_BOOKING_CODE,
      user_id: null,
      showtime_id: showtime.id,
      hold_id: hold.id,
      guest_name: 'Khách Demo',
      guest_email: 'demo@example.com',
      guest_phone: '+84900000001',
      status: 'confirmed',
      total_amount: seatPrice,
      seat_subtotal: seatPrice,
      combo_subtotal: 0,
      payment_attempt_count: 1,
      payment_session_status: 'succeeded',
    }).returning('*');

    await trx('seat_holds').where({ id: hold.id }).update({ booking_id: booking.id });
    await trx('booking_seats').insert({
      booking_id: booking.id,
      showtime_id: showtime.id,
      seat_id: seat.id,
      seat_price: seatPrice,
      active: true,
    });
    return booking;
  });
}

export async function seed(knex) {
  assertDemoSeedAllowed();
  const cinema = await knex('cinemas').where({ slug: DEMO_CINEMA_SLUG, is_active: true }).first();
  if (!cinema) throw new Error(`Missing demo cinema ${DEMO_CINEMA_SLUG}; run 010_master_data first`);

  const [screens, movies] = await Promise.all([
    knex('screens').where({ cinema_id: cinema.id, is_active: true }).orderBy('name'),
    knex('movies').select('id', 'duration_minutes', 'slug').where('status', 'now_showing').orderBy('slug'),
  ]);
  if (screens.length < 3) throw new Error('Need three active demo screens; run 010_master_data first');
  if (!movies.length) throw new Error('Need at least one now_showing movie; run 020_catalog first');

  const weekdayDate = nextDateMatching((day) => day >= 1 && day <= 5);
  const saturday = nextDateMatching((day) => day === 6);
  const sunday = addCalendarDays(saturday, 1);
  const schedule = [
    { format: '2D', date: weekdayDate, time: '18:00' },
    { format: '2D', date: saturday, time: '11:00' },
    { format: '3D', date: saturday, time: '15:00' },
    { format: 'IMAX', date: sunday, time: '18:00' },
  ];

  const showtimes = [];
  for (const [index, item] of schedule.entries()) {
    const screen = screens[index % screens.length];
    const movie = movies[index % movies.length];
    showtimes.push(await ensureShowtime(knex, { ...item, screen, movie }));
  }

  const demoWeekdayShowtime = showtimes[0];
  const demoScreen = screens[0];
  await ensureDemoBooking(knex, demoWeekdayShowtime, demoScreen);
}
