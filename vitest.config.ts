import { defineConfig } from 'vitest/config';
import config from './vite.config';

export default defineConfig({
  resolve: config.resolve,
  test: { globals: true, environment: 'node', include: ['mcp/**/*.test.ts', 'src/**/*.test.ts', 'scripts/**/*.test.ts'], maxWorkers: 4, testTimeout: 30_000 },
});
