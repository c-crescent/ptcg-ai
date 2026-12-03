import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // GitHub Pages serves the site from /<repo>/; the deploy workflow sets BASE_PATH.
  base: (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.BASE_PATH ?? '/',
  plugins: [react()],
  test: {
    environment: 'node',
    isolate: false,
    // Hard cap: never more than 10 cores.
    maxWorkers: 10,
    minWorkers: 1,
    include: ['src/**/*.test.ts'],
  },
});
