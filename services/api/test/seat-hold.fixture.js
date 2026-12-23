import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import knex from 'knex';
import { afterAll, beforeAll, beforeEach } from 'vitest';

// Each suite owns its schema, including the Knex migration tables.
export function useSeatHoldDatabase() {
  const connection = process.env.SEAT_HOLD_TEST_DATABASE_URL;
  if (!connection || !new URL(connection).pathname.endsWith('_test')) {
    throw new Error('Set SEAT_HOLD_TEST_DATABASE_URL to a dedicated database ending in _test');
  }
  const schema = 'hold_test_' + randomUUID().replaceAll('-', '');
  const db = knex({
    client: 'pg',
    connection,
    searchPath: [schema],
    pool: { min: 0, max: 4 },
    migrations: {
      directory: fileURLToPath(new URL('../src/db/migrations/', import.meta.url)),
      schemaName: schema,
    },
  });

  beforeAll(async () => {
    await db.raw('CREATE SCHEMA ??', [schema]);
    await db.migrate.latest();
  });
  afterAll(async () => {
    try {
      await db.raw('DROP SCHEMA IF EXISTS ?? CASCADE', [schema]);
    } finally {
      await db.destroy();
    }
  });

  beforeEach(async () => {
    await db('booking_seats').del();
    await db('seat_hold_items').del();
    // A consumed hold and its booking reference each other.
    await db('seat_holds').whereNotNull('booking_id').update({ booking_id: null });
    await db('bookings').del();
    await db('seat_holds').del();
  });

  return db;
}

export async function seedSeatHoldDatabase(db) {
  const [user] = await db('users')
    .insert({ full_name: 'Test', email: 'hold@example.com', password_hash: 'test' })
    .returning('id');
  const customer = { type: 'customer', userId: user.id };
  const [cinema] = await db('cinemas')
    .insert({ name: 'Test', slug: 'test', address: 'Test', city: 'HCM' })
    .returning('id');
  const [screen] = await db('screens')
    .insert({ cinema_id: cinema.id, name: 'Test' })
    .returning('id');
  const [movie] = await db('movies')
    .insert({
      title: 'Test',
      slug: 'test',
      duration_minutes: 90,
      status: 'now_showing',
      age_rating: 'T13',
    })
    .returning('id');
  const shows = await db('showtimes')
    .insert(
      [1, 2].map((days) => ({
        movie_id: movie.id,
        screen_id: screen.id,
        format: '2D',
        status: 'on_sale',
        starts_at: db.raw("now() + ? * interval '1 day'", [days]),
        ends_at: db.raw("now() + ? * interval '1 day' + interval '2 hours'", [days]),
      })),
    )
    .returning('id');
  const [first, second] = shows.map((s) => s.id);
  const row = await db('seats')
    .insert(
      [1, 2, 3, 4, 5, 6].map((col) => ({
        screen_id: screen.id,
        row_label: 'A',
        col_number: col,
        seat_type: 'normal',
        is_active: col !== 4,
      })),
    )
    .returning(['id', 'col_number']);
  const seats = row.sort((a, b) => a.col_number - b.col_number).map((s) => s.id);
  return { customer, first, second, seats };
}
