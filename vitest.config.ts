import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC is used so that TypeScript decorator metadata (required by NestJS
// dependency injection and class-validator) is emitted during tests.
// Inline projects inherit the root plugins in Vitest 5. Test APIs
// (describe, it, expect, vi, ...) are imported explicitly from "vitest".
const swcPlugin = swc.vite({ module: { type: 'es6' } });

export default defineConfig({
  plugins: [swcPlugin],
  test: {
    environment: 'node',
    projects: [
      {
        test: {
          name: 'unit',
          include: ['src/**/*.spec.ts'],
          setupFiles: ['test/setup/unit.setup.ts'],
        },
      },
      {
        test: {
          name: 'integration',
          include: ['test/**/*.int-spec.ts'],
          globalSetup: ['test/setup/integration.global-setup.ts'],
          setupFiles: ['test/setup/integration.setup.ts'],
          // Integration tests share one test database, so run files serially.
          fileParallelism: false,
          testTimeout: 30000,
          hookTimeout: 60000,
        },
      },
    ],
  },
});
