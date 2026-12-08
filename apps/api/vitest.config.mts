import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // Every integration test truncates and re-seeds the shared test database,
    // so files and cases must not overlap.
    fileParallelism: false,
    sequence: { concurrent: false },
    testTimeout: 60_000,
    hookTimeout: 60_000,
  },
});
