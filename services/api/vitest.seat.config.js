import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/seat.integration.js'],
    testTimeout: 30_000,
    hookTimeout: 60_000,
    sequence: { concurrent: false },
  },
});