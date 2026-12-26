import bcrypt from 'bcrypt';
import { assertDemoSeedAllowed } from '../fixtures/demo-seed-guard.js';

// Public development credentials; never seed these into a live deployment.
const DEMO_PASSWORD = 'CinemaDemo@2026';
const USERS = [
  { email: 'admin@demo.cinema.local', full_name: 'Admin Demo', role: 'admin' },
  { email: 'manager@demo.cinema.local', full_name: 'Manager Demo', role: 'manager' },
  { email: 'staff@demo.cinema.local', full_name: 'Staff Demo', role: 'staff' },
  { email: 'customer1@demo.cinema.local', full_name: 'Khách Demo 1', role: 'customer' },
  { email: 'customer2@demo.cinema.local', full_name: 'Khách Demo 2', role: 'customer' },
];

export async function seed(knex) {
  assertDemoSeedAllowed();
  await knex.transaction(async (trx) => {
    const cinema = await trx('cinemas')
      .where({ slug: 'cinema-demo-quan-1', is_active: true })
      .first();
    if (!cinema) throw new Error('Missing active demo cinema; run 010_master_data first');

    for (const user of USERS) {
      if (await trx('users').where({ email: user.email }).first()) continue;
      const [created] = await trx('users')
        .insert({
          ...user,
          password_hash: await bcrypt.hash(DEMO_PASSWORD, 10),
          is_active: true,
          email_verified_at: trx.fn.now(),
        })
        .onConflict('email')
        .ignore()
        .returning('id');

      // Only assign newly inserted accounts. Reruns preserve operator changes,
      // including removed assignments or an existing account with the same email.
      if (created && ['manager', 'staff'].includes(user.role)) {
        await trx('cinema_staff_assignments').insert({
          user_id: created.id,
          cinema_id: cinema.id,
        });
      }
    }
  });
}
