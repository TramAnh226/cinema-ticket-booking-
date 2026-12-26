import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import knex from 'knex';
import request from 'supertest';
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { createKnexAuthModel } from '../src/models/auth.model.js';
import { createBookingModel } from '../src/models/booking.model.js';
import { createAnalyticsModel } from '../src/models/analytics.model.js';
import { seed as masterData } from '../src/db/seeds/010_master_data.js';
import { seed as catalog } from '../src/db/seeds/020_catalog.js';
import { seed as showtimes } from '../src/db/seeds/030_demo_showtimes_bookings.js';
import { seed as users } from '../src/db/seeds/040_demo_users.js';
import { seed } from '../src/db/seeds/050_demo_booking_history.js';

const connection = process.env.BOOKING_TEST_DATABASE_URL;
if (!connection || !new URL(connection).pathname.endsWith('_test')) {
  throw new Error('Use BOOKING_TEST_DATABASE_URL ending in _test');
}
const schema = 'demo_history_' + randomUUID().replaceAll('-', '');
const admin = knex({ client: 'pg', connection });
const db = knex({
  client: 'pg',
  connection,
  searchPath: [schema, 'public'],
  migrations: {
    directory: fileURLToPath(new URL('../src/db/migrations/', import.meta.url)),
    schemaName: schema,
  },
});
let trx;
beforeAll(async () => {
  await admin.raw('CREATE SCHEMA ??', [schema]);
  await db.migrate.latest();
  for (const run of [masterData, catalog, showtimes, users]) await run(db);
});
beforeEach(async () => {
  trx = await db.transaction();
});
afterEach(async () => {
  vi.useRealTimers();
  await trx.rollback();
});
afterAll(async () => {
  await db.destroy();
  try {
    await admin.raw('DROP SCHEMA ?? CASCADE', [schema]);
  } finally {
    await admin.destroy();
  }
});

async function snapshot(connection) {
  return Promise.all(
    ['users', 'showtimes', 'bookings', 'seat_holds', 'booking_seats', 'booking_combos'].map(
      (table) => connection(table).orderBy('id'),
    ),
  );
}

it('creates six customer bookings across two cinemas with consistent prices, lifecycle and seat occupancy', async () => {
  await seed(trx);
  const rows = await trx('bookings as b')
    .join('showtimes as st', 'st.id', 'b.showtime_id')
    .join('screens as sc', 'sc.id', 'st.screen_id')
    .join('cinemas as c', 'c.id', 'sc.cinema_id')
    .join('seat_holds as h', 'h.id', 'b.hold_id')
    .join('booking_seats as bs', 'bs.booking_id', 'b.id')
    .join('booking_combos as bc', 'bc.booking_id', 'b.id')
    .where('b.booking_code', 'like', 'DEMO100%')
    .select(
      'b.*',
      'st.starts_at',
      'st.status as showtime_status',
      'c.slug',
      'bs.active',
      'bs.seat_price',
      'bc.unit_price',
      'bc.quantity',
      'h.booking_id as hold_booking_id',
      'h.user_id as hold_user_id',
    );
  expect(rows).toHaveLength(6);
  expect(new Set(rows.map((row) => row.slug)).size).toBe(2);
  expect(new Set(rows.map((row) => row.user_id)).size).toBe(2);
  expect(rows.map((row) => row.status).sort()).toEqual([
    'cancelled',
    'checked_in',
    'checked_in',
    'confirmed',
    'confirmed',
    'expired',
  ]);
  for (const row of rows) {
    expect(Number(row.total_amount)).toBe(
      Number(row.seat_price) + Number(row.unit_price) * row.quantity,
    );
    expect(Number(row.seat_subtotal)).toBe(Number(row.seat_price));
    expect(Number(row.combo_subtotal)).toBe(Number(row.unit_price) * row.quantity);
    expect(row.active).toBe(['confirmed', 'checked_in'].includes(row.status));
    expect(row.hold_booking_id).toBe(row.id);
    expect(row.hold_user_id).toBe(row.user_id);
    if (row.status === 'confirmed') {
      expect(row.starts_at.getTime()).toBeGreaterThan(Date.now());
      expect(row.showtime_status).toBe('on_sale');
    } else {
      expect(row.showtime_status).toBe('completed');
      expect(row.starts_at.getTime()).toBeLessThan(Date.now());
    }
    expect(Boolean(row.checked_in_at)).toBe(row.status === 'checked_in');
    expect(Boolean(row.cancelled_at)).toBe(row.status === 'cancelled');
  }
  const overlaps = await trx('showtimes as a')
    .join('showtimes as b', function () {
      this.on('a.screen_id', '=', 'b.screen_id').andOn('a.id', '<', 'b.id');
    })
    .whereRaw('a.starts_at < b.ends_at AND a.ends_at > b.starts_at');
  expect(overlaps).toHaveLength(0);
  expect(await trx('seat_hold_items')).toHaveLength(0);
});

it('uses the Vietnamese calendar across year boundaries and the E3 VIP surcharge formula', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-31T18:30:00Z')); // 01/01/2027, 01:30 in Vietnam.
  await trx('seats').where({ row_label: 'A', col_number: 1 }).update({ seat_type: 'vip' });
  await trx('pricing_rules').update({
    base_price: 75000,
    vip_multiplier: 1.25,
    format_surcharge: 20000,
  });
  await seed(trx);
  const rows = await trx('bookings as b')
    .join('showtimes as st', 'st.id', 'b.showtime_id')
    .whereIn('booking_code', ['DEMO1001', 'DEMO1003'])
    .orderBy('booking_code')
    .select('st.starts_at', 'b.seat_subtotal');
  expect(rows.map((row) => row.starts_at.toISOString())).toEqual([
    '2026-12-30T03:00:00.000Z',
    '2027-01-02T03:00:00.000Z',
  ]);
  expect(rows.map((row) => Number(row.seat_subtotal))).toEqual([113750, 113750]);
});

it('preserves snapshots and operator changes on rerun, including after the calendar day changes', async () => {
  await seed(trx);
  await trx('users')
    .where({ email: 'customer1@demo.cinema.local' })
    .update({ role: 'staff', is_active: false });
  await trx('combos').where({ slug: 'combo-solo' }).update({ is_active: false });
  await trx('bookings')
    .where({ booking_code: 'DEMO1003' })
    .update({ status: 'checked_in', checked_in_at: new Date() });
  const before = await snapshot(trx);
  await seed(trx);
  expect(await snapshot(trx)).toEqual(before);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(Date.now() + 86_400_000));
  await seed(trx);
  expect(await snapshot(trx)).toEqual(before);
});

it('rolls back all history if a later cinema prerequisite is unavailable', async () => {
  await trx('cinemas').where({ slug: 'cinema-demo-thu-duc' }).update({ is_active: false });
  const before = await snapshot(trx);
  await expect(seed(trx)).rejects.toThrow('Missing active demo cinema');
  expect(await snapshot(trx)).toEqual(before);
});

it('refuses to add history for a demo email whose role was changed', async () => {
  await trx('users').where({ email: 'customer2@demo.cinema.local' }).update({ role: 'admin' });
  const before = await snapshot(trx);
  await expect(seed(trx)).rejects.toThrow('Missing active demo customer');
  expect(await snapshot(trx)).toEqual(before);
});

it('refuses an occupied time slot and leaves the existing screening unchanged', async () => {
  await seed(trx);
  const booking = await trx('bookings').where({ booking_code: 'DEMO1001' }).first();
  await trx('seat_holds').where({ id: booking.hold_id }).update({ booking_id: null });
  await trx('bookings').where({ id: booking.id }).delete();
  const before = await snapshot(trx);
  await expect(seed(trx)).rejects.toThrow('overlaps an existing showtime');
  expect(await snapshot(trx)).toEqual(before);
});

it('supports customer history, scoped manager analytics and staff check-in through real API routes', async () => {
  await seed(trx);
  const app = createApp({
    authModel: createKnexAuthModel(trx),
    bookingModel: createBookingModel(trx),
    analyticsModel: createAnalyticsModel(trx),
    authRateLimitMax: 100,
  });
  async function login(name) {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({
        email: `${name}@demo.cinema.local`,
        password: 'CinemaDemo@2026',
      })
      .expect(200);
    return `Bearer ${res.body.accessToken}`;
  }
  const customer = await login('customer1');
  const history = await request(app)
    .get('/api/v1/bookings/me')
    .set('Authorization', customer)
    .expect(200);
  expect(history.body.data.map((b) => b.bookingCode).sort()).toEqual([
    'DEMO1001',
    'DEMO1002',
    'DEMO1003',
  ]);
  const otherBooking = await trx('bookings').where({ booking_code: 'DEMO1006' }).first();
  await request(app)
    .get(`/api/v1/bookings/${otherBooking.id}`)
    .set('Authorization', customer)
    .expect(404);
  const range = {
    from: new Date(Date.now() - 7 * 86_400_000).toISOString(),
    to: new Date(Date.now() + 10 * 86_400_000).toISOString(),
  };
  const manager = await login('manager');
  const managerDashboard = await request(app)
    .get('/api/v1/admin/analytics/dashboard')
    .query(range)
    .set('Authorization', manager)
    .expect(200);
  const adminDashboard = await request(app)
    .get('/api/v1/admin/analytics/dashboard')
    .query(range)
    .set('Authorization', await login('admin'))
    .expect(200);
  expect(managerDashboard.body.data.cinemas).toHaveLength(1);
  expect(adminDashboard.body.data.cinemas).toHaveLength(2);
  expect(adminDashboard.body.data.totals.revenue).toBeGreaterThan(
    managerDashboard.body.data.totals.revenue,
  );
  const expected = await trx('bookings')
    .whereIn('status', ['confirmed', 'checked_in'])
    .sum('total_amount as total')
    .first();
  expect(adminDashboard.body.data.totals.revenue).toBe(Number(expected.total));
  await request(app)
    .get('/api/v1/admin/analytics/dashboard')
    .query(range)
    .set('Authorization', customer)
    .expect(403);
  const staff = await login('staff');
  await request(app)
    .post('/api/v1/staff/bookings/check-in')
    .set('Authorization', staff)
    .send({ bookingCode: 'DEMO1006' })
    .expect(404);
  await request(app)
    .post('/api/v1/staff/bookings/check-in')
    .set('Authorization', staff)
    .send({ bookingCode: 'DEMO1003' })
    .expect(200);
  await request(app)
    .post('/api/v1/staff/bookings/check-in')
    .set('Authorization', staff)
    .send({ bookingCode: 'DEMO1003' })
    .expect(409);
});
