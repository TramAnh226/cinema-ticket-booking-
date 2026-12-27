import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import knex from 'knex';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { createKnexAuthModel } from '../src/models/auth.model.js';
import { seed as masterData } from '../src/db/seeds/010_master_data.js';
import { seed } from '../src/db/seeds/040_demo_users.js';

const connection = process.env.BOOKING_TEST_DATABASE_URL;
if (!connection || !new URL(connection).pathname.endsWith('_test')) {
  throw new Error('Use BOOKING_TEST_DATABASE_URL ending in _test');
}
const schema = 'demo_users_' + randomUUID().replaceAll('-', '');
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

beforeAll(async () => {
  await admin.raw('CREATE SCHEMA ??', [schema]);
  await db.migrate.latest();
  await masterData(db);
});
beforeEach(async () => {
  await db('refresh_tokens').delete();
  await db('users').delete();
});
afterAll(async () => {
  await db.destroy();
  try {
    await admin.raw('DROP SCHEMA ?? CASCADE', [schema]);
  } finally {
    await admin.destroy();
  }
});

it('creates five verified accounts that log in with the intended roles and cinema scope', async () => {
  await seed(db);
  const app = createApp({ authModel: createKnexAuthModel(db), authRateLimitMax: 100 });
  const cinema = await db('cinemas').where({ slug: 'cinema-demo-quan-1' }).first();
  expect(await db('users')).toHaveLength(5);
  expect(await db('cinema_staff_assignments')).toHaveLength(2);
  for (const [name, role] of [
    ['admin', 'admin'],
    ['manager', 'manager'],
    ['staff', 'staff'],
    ['customer1', 'customer'],
    ['customer2', 'customer'],
  ]) {
    const response = await request(app)
      .post('/api/v1/auth/login')
      .send({
        email: `${name}@demo.cinema.local`,
        password: 'CinemaDemo@2026',
      })
      .expect(200);
    expect(response.body.user.role).toBe(role);
    expect(response.body.user.emailVerifiedAt).toBeTruthy();
    expect(response.body.user.cinemaIds).toEqual(
      ['manager', 'staff'].includes(role) ? [cinema.id] : [],
    );
    expect(response.body.user.password_hash).toBeUndefined();
    expect(response.body.accessToken).toBeTruthy();
  }
});

it('preserves IDs, passwords, roles, disabled accounts and removed assignments on rerun', async () => {
  await seed(db);
  await db('users').where({ email: 'manager@demo.cinema.local' }).update({
    password_hash: 'operator-changed-hash',
    role: 'customer',
    is_active: false,
  });
  await db('cinema_staff_assignments').delete();
  const before = await db('users').orderBy('email');
  await seed(db);
  expect(await db('users').orderBy('email')).toEqual(before);
  expect(await db('cinema_staff_assignments')).toHaveLength(0);
});

it('does not elevate an existing customer whose email matches a demo staff account', async () => {
  const [existing] = await db('users')
    .insert({
      email: 'staff@demo.cinema.local',
      full_name: 'Existing customer',
      role: 'customer',
      password_hash: 'existing-hash',
    })
    .returning('*');
  await seed(db);
  expect(await db('users').where({ id: existing.id }).first()).toEqual(existing);
  expect(await db('cinema_staff_assignments').where({ user_id: existing.id })).toHaveLength(0);
});

it('fails without partial accounts when the prerequisite cinema is unavailable', async () => {
  await db.transaction(async (trx) => {
    await trx('cinemas').where({ slug: 'cinema-demo-quan-1' }).update({ is_active: false });
    await expect(seed(trx)).rejects.toThrow('Missing active demo cinema');
    expect(await trx('users')).toHaveLength(0);
    await trx.rollback();
  });
});

it('rolls back all accounts if an assignment insert fails', async () => {
  await db.transaction(async (trx) => {
    await trx.raw(
      'ALTER TABLE cinema_staff_assignments ADD CONSTRAINT fail_demo_assignment CHECK (false)',
    );
    await expect(seed(trx)).rejects.toThrow();
    expect(await trx('users')).toHaveLength(0);
    await trx.rollback();
  });
});
