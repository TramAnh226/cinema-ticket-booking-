import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/seat-hold.integration.js'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
  },
});
