import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    globals: false,
    testTimeout: 60000,
    hookTimeout: 180000,
    fileParallelism: false,
    include: ['test/**/*.test.ts']
  }
});
