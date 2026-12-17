// Run explicitly with: npx vitest run --config vitest.masterdata.config.js --workspace=@cinema/api
import '../src/openapi/extendZod.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, test } from 'vitest';
import createKnex from 'knex';
import request from 'supertest';
import {
  cinemaResponseSchema,
  comboResponseSchema,
  pricingRuleResponseSchema,
  screenResponseSchema,
  seatResponseSchema,
} from '@cinema/shared';
import { createApp } from '../src/app.js';
import { createMasterDataModel } from '../src/models/masterdata.model.js';
import { signAccessToken } from '../src/services/token.service.js';

const connection = process.env.MASTERDATA_TEST_DATABASE_URL;
if (!connection || !new URL(connection).pathname.endsWith('_test')) {
  throw new Error('Set MASTERDATA_TEST_DATABASE_URL to a dedicated database ending in _test');
}

const schema = `masterdata_test_${randomUUID().replaceAll('-', '')}`;
const admin = createKnex({ client: 'pg', connection, pool: { min: 0, max: 1 } });
const db = createKnex({
  client: 'pg',
  connection,
  searchPath: [schema, 'public'],
  pool: { min: 0, max: 2 },
  migrations: {
    directory: fileURLToPath(new URL('../src/db/migrations/', import.meta.url)),
    schemaName: schema,
  },
});

const requiredMigrations = [
  '202612070001_create_users.js',
  '202612070002_create_refresh_tokens.js',
  '202612070003_create_cinema_staff_assignments.js',
  '202612090001_create_cinemas.js',
  '202612090002_create_screens.js',
  '202612090003_create_seats.js',
  '202612090004_create_pricing_rules.js',
  '202612090005_create_combos.js',
  '202612090006_add_cinema_staff_assignments_fk.js',
  '202612100001_alter_money_columns_to_bigint.js',
];

const app = createApp({ masterDataModel: createMasterDataModel(db) });

const adminToken = await signAccessToken({ userId: randomUUID(), role: 'admin', cinemaIds: [] });
const customerToken = await signAccessToken({
  userId: randomUUID(),
  role: 'customer',
  cinemaIds: [],
});
const staffToken = await signAccessToken({ userId: randomUUID(), role: 'staff', cinemaIds: [] });
const managerToken = await signAccessToken({
  userId: randomUUID(),
  role: 'manager',
  cinemaIds: [],
});

const authRequest = (method, path, token) => {
  const req = request(app)[method](path);
  return token ? req.set('Authorization', `Bearer ${token}`) : req;
};

beforeAll(async () => {
  await admin.raw('CREATE SCHEMA ??', [schema]);
  for (const name of requiredMigrations) {
    await db.migrate.up({ name });
  }
});

afterAll(async () => {
  await db.destroy();
  try {
    await admin.raw('DROP SCHEMA IF EXISTS ?? CASCADE', [schema]);
  } finally {
    await admin.destroy();
  }
});

beforeEach(async () => {
  await db('seats').delete();
  await db('screens').delete();
  await db('cinema_staff_assignments').delete();
  await db('cinemas').delete();
  await db('pricing_rules').delete();
  await db('combos').delete();
});

test('requires authentication (401) and admin role (403) for all cinema and screen write routes', async () => {
  const dummyId = randomUUID();
  const routes = [
    ['post', '/api/v1/cinemas', { name: 'Rạp A', slug: 'rap-a', address: '123', city: 'HCM' }],
    ['patch', `/api/v1/cinemas/${dummyId}`, { name: 'Rạp B' }],
    ['delete', `/api/v1/cinemas/${dummyId}`, undefined],
    ['post', '/api/v1/screens', { cinemaId: dummyId, name: 'Phòng 1' }],
    ['patch', `/api/v1/screens/${dummyId}`, { name: 'Phòng 2' }],
    ['delete', `/api/v1/screens/${dummyId}`, undefined],
  ];

  for (const [method, path, body] of routes) {
    const noAuth = await authRequest(method, path, null).send(body);
    assert.equal(noAuth.status, 401);

    for (const token of [customerToken, staffToken, managerToken]) {
      const forbidden = await authRequest(method, path, token).send(body);
      assert.equal(forbidden.status, 403);
    }
  }
});

test('POST /cinemas creates cinema with 201 + Location, enforces unique slug (409) and strict validation (422)', async () => {
  const payload = {
    name: 'CineVN Quận 1',
    slug: 'cinevn-quan-1',
    address: '123 Lê Lợi',
    city: 'Ho Chi Minh City',
    phone: '0281234567',
  };

  const created = await authRequest('post', '/api/v1/cinemas', adminToken).send(payload);
  assert.equal(created.status, 201);
  assert.equal(created.headers.location, `/api/v1/cinemas/${created.body.data.id}`);
  assert.equal(cinemaResponseSchema.safeParse(created.body.data).success, true);
  assert.equal(created.body.data.created_at, undefined);
  assert.equal(created.body.data.updated_at, undefined);
  assert.equal(created.body.data.isActive, true);

  const duplicate = await authRequest('post', '/api/v1/cinemas', adminToken).send(payload);
  assert.equal(duplicate.status, 409);
  assert.equal(duplicate.body.error.code, 'SLUG_EXISTS');

  const invalidCases = [
    { ...payload, name: '   ' },
    { ...payload, slug: 'INVALID SLUG!' },
    { ...payload, extraField: 'nope' },
    { ...payload, phone: '0'.repeat(25) },
  ];
  for (const invalid of invalidCases) {
    const res = await authRequest('post', '/api/v1/cinemas', adminToken).send(invalid);
    assert.equal(res.status, 422);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  }
});

test('GET /cinemas and GET /cinemas/:id support pagination, city/isActive filters, sorting and validation', async () => {
  await db('cinemas').insert([
    { name: 'Beta Cinema', slug: 'beta', address: 'A', city: 'HCM', is_active: true },
    { name: 'Alpha Cinema', slug: 'alpha', address: 'B', city: 'HCM', is_active: true },
    { name: 'Gamma Cinema', slug: 'gamma', address: 'C', city: 'HN', is_active: true },
    { name: 'Inactive Cinema', slug: 'inactive', address: 'D', city: 'HCM', is_active: false },
  ]);

  const list = await request(app).get('/api/v1/cinemas?city=HCM&pageSize=1&page=1');
  assert.equal(list.status, 200);
  assert.equal(list.body.data.length, 1);
  assert.equal(list.body.data[0].slug, 'alpha');
  assert.deepEqual(list.body.pagination, { page: 1, pageSize: 1, total: 2, totalPages: 2 });

  const inactiveList = await request(app).get('/api/v1/cinemas?isActive=false');
  assert.equal(inactiveList.status, 200);
  assert.equal(inactiveList.body.data.length, 1);
  assert.equal(inactiveList.body.data[0].slug, 'inactive');

  const detail = await request(app).get(`/api/v1/cinemas/${list.body.data[0].id}`);
  assert.equal(detail.status, 200);
  assert.equal(detail.body.data.slug, 'alpha');

  const notFound = await request(app).get(`/api/v1/cinemas/${randomUUID()}`);
  assert.equal(notFound.status, 404);
  assert.equal(notFound.body.error.code, 'CINEMA_NOT_FOUND');

  assert.equal((await request(app).get('/api/v1/cinemas/not-a-uuid')).status, 400);
  assert.equal((await request(app).get('/api/v1/cinemas?pageSize=101')).status, 400);

  const unknownQuery = await request(app).get('/api/v1/cinemas?unknown=1');
  assert.equal(unknownQuery.status, 400);
  assert.equal(unknownQuery.body.error.code, 'VALIDATION_ERROR');
});

test('PATCH and DELETE /cinemas/:id handle partial updates, empty body (422), 404, 409 RESTRICT and 204', async () => {
  const [c1, c2] = await db('cinemas')
    .insert([
      { name: 'Rạp 1', slug: 'rap-1', address: 'A', city: 'HCM', is_active: true },
      { name: 'Rạp 2', slug: 'rap-2', address: 'B', city: 'HCM', is_active: true },
    ])
    .returning('*');

  const emptyPatch = await authRequest('patch', `/api/v1/cinemas/${c1.id}`, adminToken).send({});
  assert.equal(emptyPatch.status, 422);

  const dupSlug = await authRequest('patch', `/api/v1/cinemas/${c1.id}`, adminToken).send({
    slug: c2.slug,
  });
  assert.equal(dupSlug.status, 409);

  const updated = await authRequest('patch', `/api/v1/cinemas/${c1.id}`, adminToken).send({
    name: 'Rạp 1 Mới',
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.name, 'Rạp 1 Mới');

  assert.equal(
    (await authRequest('patch', `/api/v1/cinemas/${randomUUID()}`, adminToken).send({ name: 'X' }))
      .status,
    404,
  );

  await db('screens').insert({ cinema_id: c1.id, name: 'Phòng 1', is_active: true });
  const inUse = await authRequest('delete', `/api/v1/cinemas/${c1.id}`, adminToken);
  assert.equal(inUse.status, 409);
  assert.equal(inUse.body.error.code, 'RESOURCE_IN_USE');

  const deleted = await authRequest('delete', `/api/v1/cinemas/${c2.id}`, adminToken);
  assert.equal(deleted.status, 204);
  assert.equal((await authRequest('delete', `/api/v1/cinemas/${c2.id}`, adminToken)).status, 404);
});

test('POST /screens creates screen with 201 + Location, rejects invalid cinema (400), enforces unique name per cinema (409)', async () => {
  const [c1, c2] = await db('cinemas')
    .insert([
      { name: 'Rạp 1', slug: 'rap-1', address: 'A', city: 'HCM' },
      { name: 'Rạp 2', slug: 'rap-2', address: 'B', city: 'HCM' },
    ])
    .returning('*');

  const badCinema = await authRequest('post', '/api/v1/screens', adminToken).send({
    cinemaId: randomUUID(),
    name: 'Screen 1',
  });
  assert.equal(badCinema.status, 400);
  assert.equal(badCinema.body.error.code, 'INVALID_CINEMA');

  const s1 = await authRequest('post', '/api/v1/screens', adminToken).send({
    cinemaId: c1.id,
    name: 'Screen 1',
  });
  assert.equal(s1.status, 201);
  assert.equal(s1.headers.location, `/api/v1/screens/${s1.body.data.id}`);
  assert.equal(screenResponseSchema.safeParse(s1.body.data).success, true);

  const dupSameCinema = await authRequest('post', '/api/v1/screens', adminToken).send({
    cinemaId: c1.id,
    name: 'Screen 1',
  });
  assert.equal(dupSameCinema.status, 409);
  assert.equal(dupSameCinema.body.error.code, 'NAME_EXISTS');

  const sameNameOtherCinema = await authRequest('post', '/api/v1/screens', adminToken).send({
    cinemaId: c2.id,
    name: 'Screen 1',
  });
  assert.equal(sameNameOtherCinema.status, 201);
});

test('GET /screens, PATCH /screens/:id and DELETE /screens/:id (cascading seats)', async () => {
  const [c1] = await db('cinemas')
    .insert({ name: 'Rạp 1', slug: 'rap-1', address: 'A', city: 'HCM' })
    .returning('*');
  const [s1] = await db('screens')
    .insert([
      { cinema_id: c1.id, name: 'Screen B', is_active: true },
      { cinema_id: c1.id, name: 'Screen A', is_active: true },
    ])
    .returning('*');
  await db('seats').insert({
    screen_id: s1.id,
    row_label: 'A',
    col_number: 1,
    seat_type: 'normal',
  });

  const list = await request(app).get(`/api/v1/screens?cinemaId=${c1.id}&pageSize=1`);
  assert.equal(list.status, 200);
  assert.equal(list.body.data[0].name, 'Screen A');
  assert.deepEqual(list.body.pagination, { page: 1, pageSize: 1, total: 2, totalPages: 2 });

  const detail = await request(app).get(`/api/v1/screens/${s1.id}`);
  assert.equal(detail.status, 200);

  const notFound = await request(app).get(`/api/v1/screens/${randomUUID()}`);
  assert.equal(notFound.status, 404);
  assert.equal(notFound.body.error.code, 'SCREEN_NOT_FOUND');
  assert.equal((await request(app).get('/api/v1/screens/bad-id')).status, 400);

  const rejectCinemaChange = await authRequest('patch', `/api/v1/screens/${s1.id}`, adminToken).send({
    cinemaId: randomUUID(),
  });
  assert.equal(rejectCinemaChange.status, 422);

  const emptyPatch = await authRequest('patch', `/api/v1/screens/${s1.id}`, adminToken).send({});
  assert.equal(emptyPatch.status, 422);

  const dupName = await authRequest('patch', `/api/v1/screens/${s1.id}`, adminToken).send({
    name: 'Screen A',
  });
  assert.equal(dupName.status, 409);

  const patched = await authRequest('patch', `/api/v1/screens/${s1.id}`, adminToken).send({
    isActive: false,
  });
  assert.equal(patched.status, 200);
  assert.equal(patched.body.data.isActive, false);

  const del = await authRequest('delete', `/api/v1/screens/${s1.id}`, adminToken);
  assert.equal(del.status, 204);
  assert.equal(await db('seats').where({ screen_id: s1.id }).first(), undefined);
  assert.equal((await authRequest('delete', `/api/v1/screens/${s1.id}`, adminToken)).status, 404);
});


test('requires authentication (401) and admin role (403) for all seat write routes', async () => {
  const dummyId = randomUUID();
  const routes = [
    [
      'post',
      `/api/v1/screens/${dummyId}/seats`,
      { rows: [{ rowLabel: 'A', seatCount: 2, seatType: 'normal' }] },
    ],
    ['patch', `/api/v1/seats/${dummyId}`, { seatType: 'vip' }],
    ['delete', `/api/v1/seats/${dummyId}`, undefined],
  ];

  for (const [method, path, body] of routes) {
    const noAuth = await authRequest(method, path, null).send(body);
    assert.equal(noAuth.status, 401);

    for (const token of [customerToken, staffToken, managerToken]) {
      const forbidden = await authRequest(method, path, token).send(body);
      assert.equal(forbidden.status, 403);
    }
  }
});

test('POST /screens/:id/seats batch creates seats (201) with clean DTO and persists to DB', async () => {
  const [cinema] = await db('cinemas')
    .insert({ name: 'Rạp 1', slug: 'rap-1', address: 'A', city: 'HCM' })
    .returning('*');
  const [screen] = await db('screens')
    .insert({ cinema_id: cinema.id, name: 'Screen 1' })
    .returning('*');

  const res = await authRequest('post', `/api/v1/screens/${screen.id}/seats`, adminToken).send({
    rows: [
      { rowLabel: 'A', seatCount: 3, seatType: 'normal' },
      { rowLabel: 'B', seatCount: 2, seatType: 'vip' },
    ],
  });

  assert.equal(res.status, 201);
  assert.equal(res.body.data.length, 5);
  for (const seat of res.body.data) {
    assert.equal(seatResponseSchema.safeParse(seat).success, true);
    assert.equal(seat.created_at, undefined);
    assert.equal(seat.updated_at, undefined);
  }

  const dbCount = Number(
    (await db('seats').where({ screen_id: screen.id }).count('* as total').first()).total,
  );
  assert.equal(dbCount, 5);
});

test('POST /screens/:id/seats returns 404 SCREEN_NOT_FOUND and 400/422 VALIDATION_ERROR on invalid inputs', async () => {
  const [cinema] = await db('cinemas')
    .insert({ name: 'Rạp 1', slug: 'rap-1', address: 'A', city: 'HCM' })
    .returning('*');
  const [screen] = await db('screens')
    .insert({ cinema_id: cinema.id, name: 'Screen 1' })
    .returning('*');

  const notFound = await authRequest('post', `/api/v1/screens/${randomUUID()}/seats`, adminToken).send({
    rows: [{ rowLabel: 'A', seatCount: 2, seatType: 'normal' }],
  });
  assert.equal(notFound.status, 404);
  assert.equal(notFound.body.error.code, 'SCREEN_NOT_FOUND');

  const badUuid = await authRequest('post', '/api/v1/screens/not-a-uuid/seats', adminToken).send({
    rows: [{ rowLabel: 'A', seatCount: 2, seatType: 'normal' }],
  });
  assert.equal(badUuid.status, 400);

  const invalidBodies = [
    { rows: [{ rowLabel: 'A', seatCount: 2, seatType: 'normal' }], extra: 1 },
    {
      rows: [
        { rowLabel: 'A', seatCount: 2, seatType: 'normal' },
        { rowLabel: 'A', seatCount: 3, seatType: 'vip' },
      ],
    },
    { rows: [{ rowLabel: 'A', seatCount: 0, seatType: 'normal' }] },
  ];
  for (const body of invalidBodies) {
    const res = await authRequest('post', `/api/v1/screens/${screen.id}/seats`, adminToken).send(body);
    assert.equal(res.status, 422);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  }
});

test('POST /screens/:id/seats rolls back all inserts and returns 409 SEAT_EXISTS on duplicate seats', async () => {
  const [cinema] = await db('cinemas')
    .insert({ name: 'Rạp 1', slug: 'rap-1', address: 'A', city: 'HCM' })
    .returning('*');
  const [screen] = await db('screens')
    .insert({ cinema_id: cinema.id, name: 'Screen 1' })
    .returning('*');

  const first = await authRequest('post', `/api/v1/screens/${screen.id}/seats`, adminToken).send({
    rows: [{ rowLabel: 'A', seatCount: 3, seatType: 'normal' }],
  });
  assert.equal(first.status, 201);

  const dup = await authRequest('post', `/api/v1/screens/${screen.id}/seats`, adminToken).send({
    rows: [{ rowLabel: 'A', seatCount: 5, seatType: 'normal' }],
  });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error.code, 'SEAT_EXISTS');

  const dbCount = Number(
    (await db('seats').where({ screen_id: screen.id }).count('* as total').first()).total,
  );
  assert.equal(dbCount, 3);
});

test('GET /screens/:id/seats returns ordered seats publicly without leaking other screens and handles 404/400', async () => {
  const [cinema] = await db('cinemas')
    .insert({ name: 'Rạp 1', slug: 'rap-1', address: 'A', city: 'HCM' })
    .returning('*');
  const [s1, s2] = await db('screens')
    .insert([
      { cinema_id: cinema.id, name: 'Screen 1' },
      { cinema_id: cinema.id, name: 'Screen 2' },
    ])
    .returning('*');

  await db('seats').insert([
    { screen_id: s1.id, row_label: 'B', col_number: 2, seat_type: 'vip' },
    { screen_id: s1.id, row_label: 'A', col_number: 2, seat_type: 'normal' },
    { screen_id: s1.id, row_label: 'A', col_number: 1, seat_type: 'normal' },
    { screen_id: s1.id, row_label: 'B', col_number: 1, seat_type: 'vip' },
    { screen_id: s2.id, row_label: 'C', col_number: 1, seat_type: 'couple' },
  ]);

  const res = await request(app).get(`/api/v1/screens/${s1.id}/seats`);
  assert.equal(res.status, 200);
  assert.deepEqual(
    res.body.data.map((s) => `${s.rowLabel}${s.colNumber}`),
    ['A1', 'A2', 'B1', 'B2'],
  );

  const notFound = await request(app).get(`/api/v1/screens/${randomUUID()}/seats`);
  assert.equal(notFound.status, 404);
  assert.equal(notFound.body.error.code, 'SCREEN_NOT_FOUND');

  assert.equal((await request(app).get('/api/v1/screens/not-a-uuid/seats')).status, 400);
});

test('PATCH /seats/:id updates seatType/isActive, validates input (422) and handles 404 SEAT_NOT_FOUND', async () => {
  const [cinema] = await db('cinemas')
    .insert({ name: 'Rạp 1', slug: 'rap-1', address: 'A', city: 'HCM' })
    .returning('*');
  const [screen] = await db('screens')
    .insert({ cinema_id: cinema.id, name: 'Screen 1' })
    .returning('*');
  const [seat] = await db('seats')
    .insert({ screen_id: screen.id, row_label: 'A', col_number: 1, seat_type: 'normal' })
    .returning('*');

  const upType = await authRequest('patch', `/api/v1/seats/${seat.id}`, adminToken).send({
    seatType: 'vip',
  });
  assert.equal(upType.status, 200);
  assert.equal(upType.body.data.seatType, 'vip');
  assert.equal((await db('seats').where({ id: seat.id }).first()).seat_type, 'vip');

  const upActive = await authRequest('patch', `/api/v1/seats/${seat.id}`, adminToken).send({
    isActive: false,
  });
  assert.equal(upActive.status, 200);
  assert.equal(upActive.body.data.isActive, false);

  for (const invalid of [{}, { rowLabel: 'B' }, { seatType: 'invalid' }]) {
    assert.equal(
      (await authRequest('patch', `/api/v1/seats/${seat.id}`, adminToken).send(invalid)).status,
      422,
    );
  }

  const notFound = await authRequest('patch', `/api/v1/seats/${randomUUID()}`, adminToken).send({
    seatType: 'couple',
  });
  assert.equal(notFound.status, 404);
  assert.equal(notFound.body.error.code, 'SEAT_NOT_FOUND');
});

test('DELETE /seats/:id removes target seat (204), returns 404 on repeat and preserves other seats', async () => {
  const [cinema] = await db('cinemas')
    .insert({ name: 'Rạp 1', slug: 'rap-1', address: 'A', city: 'HCM' })
    .returning('*');
  const [screen] = await db('screens')
    .insert({ cinema_id: cinema.id, name: 'Screen 1' })
    .returning('*');
  const [seat1, seat2] = await db('seats')
    .insert([
      { screen_id: screen.id, row_label: 'A', col_number: 1, seat_type: 'normal' },
      { screen_id: screen.id, row_label: 'A', col_number: 2, seat_type: 'normal' },
    ])
    .returning('*');

  const del = await authRequest('delete', `/api/v1/seats/${seat1.id}`, adminToken);
  assert.equal(del.status, 204);
  assert.equal(await db('seats').where({ id: seat1.id }).first(), undefined);
  assert.ok(await db('seats').where({ id: seat2.id }).first());

  const repeat = await authRequest('delete', `/api/v1/seats/${seat1.id}`, adminToken);
  assert.equal(repeat.status, 404);
  assert.equal(repeat.body.error.code, 'SEAT_NOT_FOUND');
});

test('requires authentication (401) and admin role (403) for pricing-rules and combos write routes', async () => {
  const dummyId = randomUUID();
  const routes = [
    ['post', '/api/v1/pricing-rules', { format: '2D', dayType: 'weekday', basePrice: 75000 }],
    ['patch', `/api/v1/pricing-rules/${dummyId}`, { basePrice: 80000 }],
    ['delete', `/api/v1/pricing-rules/${dummyId}`, undefined],
    ['post', '/api/v1/combos', { name: 'Combo Solo', slug: 'combo-solo', price: 65000 }],
    ['patch', `/api/v1/combos/${dummyId}`, { price: 70000 }],
    ['delete', `/api/v1/combos/${dummyId}`, undefined],
  ];

  for (const [method, path, body] of routes) {
    const noAuth = await authRequest(method, path, null).send(body);
    assert.equal(noAuth.status, 401);

    for (const token of [customerToken, staffToken, managerToken]) {
      const forbidden = await authRequest(method, path, token).send(body);
      assert.equal(forbidden.status, 403);
    }
  }
});

test('GET /pricing-rules returns ordered rules publicly with numeric fields and clean DTO', async () => {
  await db('pricing_rules').insert([
    { format: 'IMAX', day_type: 'weekend', base_price: 90000, format_surcharge: 40000 },
    { format: '2D', day_type: 'weekend', base_price: 90000, format_surcharge: 0 },
    { format: '2D', day_type: 'weekday', base_price: 75000, format_surcharge: 0 },
  ]);

  const res = await request(app).get('/api/v1/pricing-rules');
  assert.equal(res.status, 200);
  assert.deepEqual(
    res.body.data.map((r) => `${r.format}-${r.dayType}`),
    ['2D-weekday', '2D-weekend', 'IMAX-weekend'],
  );
  for (const rule of res.body.data) {
    assert.equal(pricingRuleResponseSchema.safeParse(rule).success, true);
    assert.equal(typeof rule.basePrice, 'number');
    assert.equal(Number.isInteger(rule.basePrice), true);
    assert.equal(typeof rule.formatSurcharge, 'number');
    assert.equal(Number.isInteger(rule.formatSurcharge), true);
    assert.equal(typeof rule.vipMultiplier, 'number');
    assert.equal(typeof rule.coupleMultiplier, 'number');
    assert.equal(rule.created_at, undefined);
    assert.equal(rule.updated_at, undefined);
  }
});

test('POST /pricing-rules creates rule (201 + Location + defaults), rejects duplicate (409) and invalid body (422)', async () => {
  const res = await authRequest('post', '/api/v1/pricing-rules', adminToken).send({
    format: '2D',
    dayType: 'weekday',
    basePrice: 75000,
  });
  assert.equal(res.status, 201);
  assert.equal(res.headers.location, `/api/v1/pricing-rules/${res.body.data.id}`);
  assert.equal(res.body.data.formatSurcharge, 0);
  assert.equal(res.body.data.vipMultiplier, 1.25);
  assert.equal(res.body.data.coupleMultiplier, 2.1);

  const dup = await authRequest('post', '/api/v1/pricing-rules', adminToken).send({
    format: '2D',
    dayType: 'weekday',
    basePrice: 80000,
  });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error.code, 'PRICING_RULE_EXISTS');

  const dbCount = Number((await db('pricing_rules').count('* as total').first()).total);
  assert.equal(dbCount, 1);

  for (const invalid of [
    { format: '4DX', dayType: 'weekday', basePrice: 75000 },
    { format: '3D', dayType: 'weekday', basePrice: -100 },
    { format: '3D', dayType: 'weekday', basePrice: 75000, vipMultiplier: 0 },
    { format: '3D', dayType: 'weekday', basePrice: 75000, extra: 1 },
  ]) {
    const bad = await authRequest('post', '/api/v1/pricing-rules', adminToken).send(invalid);
    assert.equal(bad.status, 422);
    assert.equal(bad.body.error.code, 'VALIDATION_ERROR');
  }
});

test('PATCH /pricing-rules/:id updates numeric fields, rejects empty/immutable/invalid body (422) and handles 404', async () => {
  const [rule] = await db('pricing_rules')
    .insert({ format: '2D', day_type: 'weekday', base_price: 75000 })
    .returning('*');

  const updated = await authRequest('patch', `/api/v1/pricing-rules/${rule.id}`, adminToken).send({
    basePrice: 85000,
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.basePrice, 85000);
  assert.equal(typeof updated.body.data.basePrice, 'number');

  for (const invalid of [{}, { format: '3D' }, { dayType: 'weekend' }]) {
    assert.equal(
      (await authRequest('patch', `/api/v1/pricing-rules/${rule.id}`, adminToken).send(invalid))
        .status,
      422,
    );
  }

  const notFound = await authRequest(
    'patch',
    `/api/v1/pricing-rules/${randomUUID()}`,
    adminToken,
  ).send({ basePrice: 90000 });
  assert.equal(notFound.status, 404);
  assert.equal(notFound.body.error.code, 'PRICING_RULE_NOT_FOUND');
  assert.equal(
    (
      await authRequest('patch', '/api/v1/pricing-rules/not-a-uuid', adminToken).send({
        basePrice: 90000,
      })
    ).status,
    400,
  );
});

test('DELETE /pricing-rules/:id deletes target (204), returns 404 on repeat and keeps others', async () => {
  const [r1, r2] = await db('pricing_rules')
    .insert([
      { format: '2D', day_type: 'weekday', base_price: 75000 },
      { format: '3D', day_type: 'weekday', base_price: 75000 },
    ])
    .returning('*');

  assert.equal((await authRequest('delete', `/api/v1/pricing-rules/${r1.id}`, adminToken)).status, 204);
  assert.equal(await db('pricing_rules').where({ id: r1.id }).first(), undefined);
  assert.ok(await db('pricing_rules').where({ id: r2.id }).first());

  const repeat = await authRequest('delete', `/api/v1/pricing-rules/${r1.id}`, adminToken);
  assert.equal(repeat.status, 404);
  assert.equal(repeat.body.error.code, 'PRICING_RULE_NOT_FOUND');
});

test('GET /combos and GET /combos/:id support pagination, isActive filter, numeric price and 404', async () => {
  const [c1] = await db('combos')
    .insert([
      { name: 'Beta Combo', slug: 'beta-combo', price: 80000, is_active: true },
      { name: 'Alpha Combo', slug: 'alpha-combo', price: 65000, is_active: true },
      { name: 'Hidden Combo', slug: 'hidden-combo', price: 50000, is_active: false },
    ])
    .returning('*');

  const list = await request(app).get('/api/v1/combos?pageSize=1&page=1');
  assert.equal(list.status, 200);
  assert.equal(list.body.data[0].slug, 'alpha-combo');
  assert.equal(typeof list.body.data[0].price, 'number');
  assert.equal(Number.isInteger(list.body.data[0].price), true);
  assert.deepEqual(list.body.pagination, { page: 1, pageSize: 1, total: 2, totalPages: 2 });

  const inactive = await request(app).get('/api/v1/combos?isActive=false');
  assert.equal(inactive.status, 200);
  assert.equal(inactive.body.data.length, 1);
  assert.equal(inactive.body.data[0].slug, 'hidden-combo');

  const detail = await request(app).get(`/api/v1/combos/${c1.id}`);
  assert.equal(detail.status, 200);
  assert.equal(comboResponseSchema.safeParse(detail.body.data).success, true);

  const notFound = await request(app).get(`/api/v1/combos/${randomUUID()}`);
  assert.equal(notFound.status, 404);
  assert.equal(notFound.body.error.code, 'COMBO_NOT_FOUND');
});

test('POST /combos creates combo (201 + Location), rejects duplicate slug (409) and invalid data (422)', async () => {
  const payload = {
    name: 'Combo Solo',
    slug: 'combo-solo',
    description: '1 bắp + 1 nước',
    price: 65000,
    imageUrl: 'https://cdn.cinevn.local/solo.png',
  };

  const created = await authRequest('post', '/api/v1/combos', adminToken).send(payload);
  assert.equal(created.status, 201);
  assert.equal(created.headers.location, `/api/v1/combos/${created.body.data.id}`);
  assert.equal(comboResponseSchema.safeParse(created.body.data).success, true);

  const dup = await authRequest('post', '/api/v1/combos', adminToken).send(payload);
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error.code, 'SLUG_EXISTS');
  assert.equal(Number((await db('combos').count('* as total').first()).total), 1);

  for (const invalid of [
    { ...payload, price: -1 },
    { ...payload, name: ' ' },
    { ...payload, slug: 'BAD SLUG' },
    { ...payload, imageUrl: 'ftp://invalid.com/a.png' },
    { ...payload, extra: 1 },
  ]) {
    const res = await authRequest('post', '/api/v1/combos', adminToken).send(invalid);
    assert.equal(res.status, 422);
    assert.equal(res.body.error.code, 'VALIDATION_ERROR');
  }
});

test('PATCH and DELETE /combos/:id handle updates, duplicate slug (409), invalid body (422), 404 and 204', async () => {
  const [c1, c2] = await db('combos')
    .insert([
      { name: 'Combo 1', slug: 'combo-1', price: 65000, is_active: true },
      { name: 'Combo 2', slug: 'combo-2', price: 95000, is_active: true },
    ])
    .returning('*');

  const updated = await authRequest('patch', `/api/v1/combos/${c1.id}`, adminToken).send({
    price: 70000,
    isActive: false,
  });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.data.price, 70000);
  assert.equal(updated.body.data.isActive, false);

  const dupSlug = await authRequest('patch', `/api/v1/combos/${c1.id}`, adminToken).send({
    slug: c2.slug,
  });
  assert.equal(dupSlug.status, 409);
  assert.equal(dupSlug.body.error.code, 'SLUG_EXISTS');

  for (const invalid of [{}, { extra: 1 }]) {
    assert.equal(
      (await authRequest('patch', `/api/v1/combos/${c1.id}`, adminToken).send(invalid)).status,
      422,
    );
  }

  const notFoundPatch = await authRequest('patch', `/api/v1/combos/${randomUUID()}`, adminToken).send(
    { price: 50000 },
  );
  assert.equal(notFoundPatch.status, 404);
  assert.equal(notFoundPatch.body.error.code, 'COMBO_NOT_FOUND');

  assert.equal((await authRequest('delete', `/api/v1/combos/${c1.id}`, adminToken)).status, 204);
  assert.equal(await db('combos').where({ id: c1.id }).first(), undefined);

  const notFoundDel = await authRequest('delete', `/api/v1/combos/${c1.id}`, adminToken);
  assert.equal(notFoundDel.status, 404);
  assert.equal(notFoundDel.body.error.code, 'COMBO_NOT_FOUND');
});

test('DELETE /cinemas/:id is blocked (409 RESOURCE_IN_USE) while staff are assigned and keeps the assignment', async () => {
  const [cinema] = await db('cinemas')
    .insert({ name: 'Rạp Nhân viên', slug: 'rap-nhan-vien', address: '1 Test', city: 'HCM' })
    .returning('*');
  const [user] = await db('users')
    .insert({
      full_name: 'Nhân viên Test',
      email: `staff-${randomUUID()}@example.test`,
      password_hash: 'not-a-real-hash',
      role: 'staff',
    })
    .returning('*');
  await db('cinema_staff_assignments').insert({ user_id: user.id, cinema_id: cinema.id });

  const res = await authRequest('delete', `/api/v1/cinemas/${cinema.id}`, adminToken);
  assert.equal(res.status, 409);
  assert.equal(res.body.error.code, 'RESOURCE_IN_USE');

  const remaining = await db('cinema_staff_assignments')
    .where({ cinema_id: cinema.id })
    .count('* as total')
    .first();
  assert.equal(Number(remaining.total), 1);
  assert.ok(await db('cinemas').where({ id: cinema.id }).first());
});

test('uses bigint for money columns and keeps numeric for seat multipliers in PostgreSQL schema', async () => {
  const rows = await db('information_schema.columns')
    .select('table_name', 'column_name', 'data_type')
    .where({ table_schema: schema })
    .whereIn('table_name', ['combos', 'pricing_rules']);

  const typeOf = (table, col) =>
    rows.find((r) => r.table_name === table && r.column_name === col)?.data_type;

  assert.equal(typeOf('combos', 'price'), 'bigint');
  assert.equal(typeOf('pricing_rules', 'base_price'), 'bigint');
  assert.equal(typeOf('pricing_rules', 'format_surcharge'), 'bigint');
  assert.equal(typeOf('pricing_rules', 'vip_multiplier'), 'numeric');
  assert.equal(typeOf('pricing_rules', 'couple_multiplier'), 'numeric');
});

test('POST /pricing-rules and POST /combos reject non-integer money values with 422 VALIDATION_ERROR', async () => {
  const badPricing = await authRequest('post', '/api/v1/pricing-rules', adminToken).send({
    format: '2D',
    dayType: 'weekday',
    basePrice: 75000.5,
  });
  assert.equal(badPricing.status, 422);
  assert.equal(badPricing.body.error.code, 'VALIDATION_ERROR');

  const badCombo = await authRequest('post', '/api/v1/combos', adminToken).send({
    name: 'Combo Lẻ',
    slug: 'combo-le',
    price: 65000.5,
  });
  assert.equal(badCombo.status, 422);
  assert.equal(badCombo.body.error.code, 'VALIDATION_ERROR');
});

