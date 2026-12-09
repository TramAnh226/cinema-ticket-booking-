import { defineConfig } from 'vitest/config';

// Opt-in config: normal npm test remains independent of PostgreSQL.
// The DB suite itself fails explicitly if the dedicated test URL is absent.
export default defineConfig({
  test: {
    include: ['test/**/*.test.js', 'test/catalog.integration.js'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    sequence: { concurrent: false },
  },
});
