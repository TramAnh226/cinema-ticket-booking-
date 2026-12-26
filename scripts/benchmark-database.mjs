import { randomUUID } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import knex from 'knex';
import { createCatalogModel } from '../services/api/src/models/catalog.model.js';
import { createShowtimeModel } from '../services/api/src/models/showtime.model.js';
import { createSeatModel } from '../services/api/src/models/seat.model.js';
import { seed as masterData } from '../services/api/src/db/seeds/010_master_data.js';
import { seed as catalog } from '../services/api/src/db/seeds/020_catalog.js';
import { seed as showtimes } from '../services/api/src/db/seeds/030_demo_showtimes_bookings.js';
import { up as createIndexes } from '../services/api/src/db/migrations/202612240001_add_dashboard_query_indexes.js';

const connection = process.env.PERF_TEST_DATABASE_URL;
if (!connection || !new URL(connection).pathname.endsWith('_test')) {
  throw new Error('PERF_TEST_DATABASE_URL must point to a disposable database ending in _test');
}
const out = path.resolve(process.env.PERF_OUTPUT_DIR || 'tmp/performance');
const schema = `perf_${randomUUID().replaceAll('-', '')}`;
const admin = knex({ client: 'pg', connection });
const db = knex({
  client: 'pg',
  connection,
  searchPath: [schema, 'public'],
  migrations: {
    directory: fileURLToPath(new URL('../services/api/src/db/migrations/', import.meta.url)),
    schemaName: schema,
  },
});
const indexes = [
  'idx_showtimes_analytics_range',
  'idx_bookings_analytics_showtime_status',
  'idx_seats_active_screen_order',
];
const iterations = 10;
const results = {
  measuredAt: new Date().toISOString(),
  sourceCommit: process.env.PERF_COMMIT,
  node: process.version,
  iterations,
  warmups: 1,
  droppedIndexes: indexes,
  datasets: [],
};
function summary(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return { median: (sorted[4] + sorted[5]) / 2, p95: sorted[9] };
}
async function counts() {
  const values = {};
  for (const table of [
    'movies',
    'cinemas',
    'screens',
    'seats',
    'showtimes',
    'bookings',
    'booking_seats',
  ]) {
    values[table] = Number((await db(table).count('* as n').first()).n);
  }
  return values;
}
async function capture(run) {
  const queries = [];
  const listener = (q) => {
    if (/^\s*(select|with)/i.test(q.sql)) queries.push({ sql: q.sql, bindings: q.bindings || [] });
  };
  db.on('query', listener);
  try {
    await run();
  } finally {
    db.removeListener('query', listener);
  }
  return queries;
}
async function measureDataset(name) {
  const show = await db('showtimes')
    .where('starts_at', '>', db.fn.now())
    .orderBy('starts_at')
    .first();
  const date = (
    await db.raw("SELECT (?::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh')::date::text AS date", [
      show.starts_at,
    ])
  ).rows[0].date;
  const requests = [
    {
      name: 'movies',
      queries: await capture(() =>
        createCatalogModel(db).listMovies({ page: 1, pageSize: 10, sort: 'release_desc' }),
      ),
    },
    {
      name: 'showtimes',
      queries: await capture(() => createShowtimeModel(db).listShowtimes({ date, pageSize: 20 })),
    },
    { name: 'seats', queries: await capture(() => createSeatModel(db).getSeatStatuses(show.id)) },
  ];
  const dataset = { name, rows: await counts(), showtimeId: show.id, date, phases: [] };
  await db.raw('ANALYZE');
  // Only this random schema is changed; rollback also restores indexes on failure.
  await db.transaction(async (trx) => {
    for (const index of indexes) await trx.raw('DROP INDEX ??.??', [schema, index]);
    for (const phase of ['without-dashboard-indexes', 'with-dashboard-indexes']) {
      if (phase === 'with-dashboard-indexes') await createIndexes(trx);
      const measurements = [];
      for (const request of requests) {
        for (const [statement, q] of request.queries.entries()) {
          const bindings = [];
          const sql = q.sql.replace(/\$(\d+)/g, (_, number) => {
            bindings.push(q.bindings[Number(number) - 1]);
            return '?';
          });
          const params = bindings.length ? bindings : q.bindings;
          const samples = [];
          let plan;
          for (let i = -1; i < iterations; i += 1) {
            const explained = await trx.raw(
              `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON) ${sql}`,
              params,
            );
            const entry = explained.rows[0]['QUERY PLAN'][0];
            if (i >= 0)
              samples.push({
                planningMs: entry['Planning Time'],
                executionMs: entry['Execution Time'],
              });
            plan = entry.Plan;
          }
          measurements.push({
            request: request.name,
            statement,
            sql: q.sql,
            bindings: q.bindings,
            samples,
            executionMs: summary(samples.map((s) => s.executionMs)),
            planningMs: summary(samples.map((s) => s.planningMs)),
            plan,
          });
        }
      }
      dataset.phases.push({ name: phase, measurements });
    }
    await trx.rollback();
  });
  results.datasets.push(dataset);
}
async function addSyntheticHistory() {
  const screens = await db('screens').orderBy('id');
  const movies = await db('movies').orderBy('slug');
  const seatRows = await db('seats').where({ row_label: 'A', col_number: 1, is_active: true });
  const rows = { showtimes: [], seat_holds: [], bookings: [], booking_seats: [] };
  const count = 5000;
  // Four screenings per room per day, all historical; cardinality fixture, not production traffic.
  const day = 86_400_000;
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - Math.ceil(count / (screens.length * 4)) - 2);
  for (let i = 0; i < count; i += 1) {
    const screen = screens[i % screens.length];
    const movie = movies[i % movies.length];
    const seat = seatRows.find((s) => s.screen_id === screen.id);
    const showId = randomUUID(),
      holdId = randomUUID(),
      bookingId = randomUUID();
    const begins = new Date(
      start.getTime() +
        Math.floor(i / (screens.length * 4)) * day +
        Math.floor((i % (screens.length * 4)) / screens.length) * 4 * 3_600_000,
    );
    rows.showtimes.push({
      id: showId,
      movie_id: movie.id,
      screen_id: screen.id,
      format: '2D',
      starts_at: begins,
      ends_at: new Date(begins.getTime() + Number(movie.duration_minutes) * 60_000),
      status: 'completed',
    });
    rows.seat_holds.push({
      id: holdId,
      showtime_id: showId,
      guest_token_hash: '0'.repeat(64),
      status: 'consumed',
      expires_at: begins,
    });
    rows.bookings.push({
      id: bookingId,
      booking_code: `PERF${String(i).padStart(8, '0')}`,
      hold_id: holdId,
      showtime_id: showId,
      guest_name: 'Synthetic benchmark',
      guest_email: 'perf@example.com',
      guest_phone: '+84900000000',
      status: 'confirmed',
      total_amount: 75000,
      seat_subtotal: 75000,
      combo_subtotal: 0,
      payment_session_status: 'succeeded',
    });
    rows.booking_seats.push({
      booking_id: bookingId,
      showtime_id: showId,
      seat_id: seat.id,
      seat_price: 75000,
      active: true,
    });
  }
  await db.transaction(async (trx) => {
    for (const [table, entries] of Object.entries(rows))
      await db.batchInsert(table, entries, 250).transacting(trx);
    await trx.raw(
      'UPDATE seat_holds h SET booking_id = b.id FROM bookings b WHERE b.hold_id = h.id',
    );
  });
}
try {
  await admin.raw('CREATE SCHEMA ??', [schema]);
  await db.migrate.latest();
  for (const seed of [masterData, catalog, showtimes]) await seed(db);
  results.postgres = (await db.raw('SELECT version()')).rows[0].version;
  await measureDataset('demo-seed');
  await addSyntheticHistory();
  await measureDataset('synthetic-5000-historical-bookings');
  mkdirSync(out, { recursive: true });
  writeFileSync(path.join(out, 'database.json'), JSON.stringify(results, null, 2) + '\n');
  process.stdout.write('Saved database.json; restoring and removing isolated schema.\n');
} finally {
  await db.destroy();
  try {
    await admin.raw('DROP SCHEMA IF EXISTS ?? CASCADE', [schema]);
  } finally {
    await admin.destroy();
  }
}
