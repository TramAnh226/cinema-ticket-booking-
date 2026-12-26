import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import knex from 'knex';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { seed as masterData } from '../src/db/seeds/010_master_data.js';
import { seed as catalog } from '../src/db/seeds/020_catalog.js';
import { seed as demo } from '../src/db/seeds/030_demo_showtimes_bookings.js';
import { createBookingModel } from '../src/models/booking.model.js';

const connection = process.env.BOOKING_TEST_DATABASE_URL;
if (!connection || !new URL(connection).pathname.endsWith('_test')) throw new Error('Use BOOKING_TEST_DATABASE_URL ending in _test');
const schema = 'staff_seed_' + randomUUID().replaceAll('-', '');
const admin = knex({ client: 'pg', connection });
const db = knex({ client: 'pg', connection, searchPath: [schema, 'public'], migrations: {
  directory: fileURLToPath(new URL('../src/db/migrations/', import.meta.url)), schemaName: schema,
} });

beforeAll(async () => {
  await admin.raw('CREATE SCHEMA ??', [schema]);
  await db.migrate.latest();
  await masterData(db);
  await catalog(db);
  // A nonzero format surcharge exposes the old formula with a VIP multiplier.
  await db('seats').where({ row_label: 'A', col_number: 1 }).update({ seat_type: 'vip' });
  await db('pricing_rules').update({ base_price: 75000, format_surcharge: 20000, vip_multiplier: 1.25 });
  await demo(db);
});
afterAll(async () => {
  await db.destroy();
  try { await admin.raw('DROP SCHEMA ?? CASCADE', [schema]); } finally { await admin.destroy(); }
});

it('seeds E3 prices without multiplying the format surcharge', async () => {
  const booking = await db('bookings').where({ booking_code: 'DEMO0001' }).first();
  const seat = await db('booking_seats').where({ booking_id: booking.id }).first();
  expect(Number(booking.total_amount)).toBe(113750);
  expect(Number(booking.seat_subtotal)).toBe(113750);
  expect(Number(seat.seat_price)).toBe(113750);
});

it('preserves showtime states and existing bookings when rerun', async () => {
  const states = ['scheduled', 'on_sale', 'started', 'completed'];
  const shows = await db('showtimes').orderBy('id');
  for (const [i, show] of shows.entries()) await db('showtimes').where({ id: show.id }).update({ status: states[i] });
  const before = await db('bookings').select('*');
  await demo(db);
  expect((await db('showtimes').orderBy('id')).map(s => s.status)).toEqual(states);
  expect(await db('bookings').select('*')).toEqual(before);
});

it('does not create a demo booking in a closed existing showtime', async () => {
  await db('seat_holds').update({ booking_id: null });
  await db('bookings').delete();
  await db('showtimes').update({ status: 'completed' });
  await demo(db);
  expect(await db('bookings')).toHaveLength(0);
  expect((await db('showtimes')).every(s => s.status === 'completed')).toBe(true);
});

it('shows ongoing screenings while enforcing cinema scope and end time', async () => {
  const cinema = await db('cinemas').where({ slug: 'cinema-demo-quan-1' }).first();
  const shows = await db('showtimes').orderBy('id');
  for (const [i, show] of shows.entries()) {
    await db('showtimes').where({ id: show.id }).update({
      status: ['started', 'on_sale', 'completed', 'started'][i],
      starts_at: db.raw("now() - interval '1 hour'"),
      ends_at: db.raw(i === 3 ? "now() - interval '1 minute'" : "now() + interval '1 hour'"),
    });
  }
  const model = createBookingModel(db);
  expect((await model.listUpcomingShowtimesForStaff([cinema.id])).map(s => s.id).sort()).toEqual(shows.slice(0, 2).map(s => s.id).sort());
  expect(await model.listUpcomingShowtimesForStaff([])).toEqual([]);
  expect(await model.listUpcomingShowtimesForStaff([randomUUID()])).toEqual([]);
  expect(await model.listUpcomingShowtimesForStaff([], { includeAll: true })).toHaveLength(2);
  await db('cinemas').where({ id: cinema.id }).update({ is_active: false });
  expect(await model.listUpcomingShowtimesForStaff([cinema.id])).toEqual([]);
});
