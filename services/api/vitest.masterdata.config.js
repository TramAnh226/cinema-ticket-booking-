import { defineConfig } from 'vitest/config';

// Opt-in config: normal npm test remains independent of PostgreSQL.
export default defineConfig({
  test: {
    include: ['test/masterdata.integration.js'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    sequence: { concurrent: false },
    // The suite sends hundreds of requests in a minute; raise the global limiter
    // (default 120/min) so it never returns 429 during these tests.
    env: { GLOBAL_RATE_LIMIT_MAX: '100000' },
  },
});
