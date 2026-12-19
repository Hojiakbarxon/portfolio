import swc from 'unplugin-swc';
import { defineConfig } from 'vitest/config';

// SWC is used so that TypeScript decorator metadata (required by NestJS
// dependency injection and class-validator) is emitted during tests.
// Inline projects inherit the root plugins and globals in Vitest 5.
const swcPlugin = swc.vite({ module: { type: 'es6' } });

export default defineConfig({
  plugins: [swcPlugin],
  test: {
    globals: true,
    environment: 'node',
    projects: [
      {
        test: {
          name: 'unit',
          globals: true,
          include: ['src/**/*.spec.ts'],
          setupFiles: ['test/setup/unit.setup.ts'],
        },
      },
      {
        test: {
          name: 'integration',
          globals: true,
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
