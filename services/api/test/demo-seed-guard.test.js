import { afterEach, expect, it, vi } from 'vitest';
import { seed as masterData } from '../src/db/seeds/010_master_data.js';
import { seed as catalog } from '../src/db/seeds/020_catalog.js';
import { seed as showtimes } from '../src/db/seeds/030_demo_showtimes_bookings.js';

afterEach(() => vi.unstubAllEnvs());
it.each([masterData, catalog, showtimes])('rejects production before any database access', async (seed) => {
  vi.stubEnv('NODE_ENV', 'production');
  const db = vi.fn();
  await expect(seed(db)).rejects.toThrow('disabled in production');
  expect(db).not.toHaveBeenCalled();
});
