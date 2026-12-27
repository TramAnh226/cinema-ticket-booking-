import { afterEach, describe, expect, it, vi } from 'vitest';
import { assertDemoSeedAllowed } from '../src/db/fixtures/demo-seed-guard.js';
import { seed as masterData } from '../src/db/seeds/010_master_data.js';
import { seed as catalog } from '../src/db/seeds/020_catalog.js';
import { seed as showtimes } from '../src/db/seeds/030_demo_showtimes_bookings.js';
import { seed as users } from '../src/db/seeds/040_demo_users.js';
import { seed as history } from '../src/db/seeds/050_demo_booking_history.js';

afterEach(() => vi.unstubAllEnvs());
describe.each([undefined, 'false', 'TRUE', '1'])(
  'without explicit opt-in (%s)',
  (allowDemoSeed) => {
    it.each([masterData, catalog, showtimes, users, history])(
      'rejects production before any database access',
      async (seed) => {
        vi.stubEnv('NODE_ENV', 'production');
        vi.stubEnv('ALLOW_DEMO_SEED', allowDemoSeed);
        const db = vi.fn();
        await expect(seed(db)).rejects.toThrow('disabled in production');
        expect(db).not.toHaveBeenCalled();
      },
    );
  },
);

it('allows production with ALLOW_DEMO_SEED=true', () => {
  vi.stubEnv('NODE_ENV', 'production');
  vi.stubEnv('ALLOW_DEMO_SEED', 'true');
  expect(() => assertDemoSeedAllowed()).not.toThrow();
});

it.each([masterData, catalog, showtimes, users, history])(
  'reaches the database in production with explicit opt-in',
  async (seed) => {
    vi.stubEnv('NODE_ENV', 'production');
    vi.stubEnv('ALLOW_DEMO_SEED', 'true');
    const sentinel = new Error('Database reached');
    const db = vi.fn(() => {
      throw sentinel;
    });
    db.transaction = db;
    await expect(seed(db)).rejects.toBe(sentinel);
    expect(db).toHaveBeenCalled();
  },
);
