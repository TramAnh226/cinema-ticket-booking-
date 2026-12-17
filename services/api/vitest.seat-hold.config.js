import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/seat-hold.integration.js', 'test/seat-hold-http.integration.js'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
