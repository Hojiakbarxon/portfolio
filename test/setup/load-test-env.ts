import { config } from 'dotenv';

/**
 * Loads `.env.test` (overriding anything inherited) and refuses to continue
 * unless DATABASE_URL points at a database whose name ends in `_test`, so the
 * integration tests can never touch the development/production database.
 */
export function loadTestEnv(): void {
  config({ path: '.env.test', override: true, quiet: true });
  process.env.NODE_ENV = 'test';
  process.env.ENV_FILE = '.env.test';

  const url = process.env.DATABASE_URL;
  const dbName = url ? new URL(url).pathname.replace(/^\//, '') : '';
  if (!/_test$/i.test(dbName)) {
    throw new Error(
      `Refusing to run integration tests: DATABASE_URL in .env.test must point to a database ending in "_test" (got "${dbName}").`,
    );
  }
}
