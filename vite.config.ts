import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  // GitHub Pages serves the site from /<repo>/; the deploy workflow sets BASE_PATH.
  base:
    (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env
      .BASE_PATH ?? '/',
  plugins: [react()],
  build: {
    rollupOptions: {
      // Journey Mode is a page of its own at /journey/. Nothing in the main game links to it.
      input: { main: 'index.html', journey: 'journey/index.html' },
    },
  },
  // Module workers, so that the bot's worker can load a deck's net when it needs it (src/ai/pilot/lead.ts).
  worker: { format: 'es' },
  server: {
    // Quick Cloudflare tunnels (`npx cloudflared tunnel --url http://localhost:5173`) for testing on a phone.
    // The leading dot allows every subdomain, as the tunnel's name changes each run.
    allowedHosts: ['.trycloudflare.com'],
  },
  test: {
    environment: 'node',
    isolate: false,
    // Worker threads, not child processes: loading the modules into each worker ("collect") takes about half the
    // time, about 15% off the whole run. No test writes process.env or changes the working directory.
    pool: 'threads',
    // Hard cap: never more than 10 cores.
    maxWorkers: 10,
    minWorkers: 1,
    include: ['src/**/*.test.ts'],
  },
});
