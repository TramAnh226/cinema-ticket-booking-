import { defineConfig } from 'vitest/config';

// Opt-in config: normal npm test remains independent of PostgreSQL.
export default defineConfig({
  test: {
    include: [
      'test/**/*.test.js',
      'test/booking.integration.js',
      'test/staff-seed.integration.js',
      'test/demo-users.integration.js',
      'test/demo-history.integration.js',
    ],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    sequence: { concurrent: false },
  },
});
