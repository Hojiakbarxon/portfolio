import { execSync } from 'node:child_process';
import { loadTestEnv } from './load-test-env.js';

/** Applies all migrations to the isolated test database once per run. */
export default function setup(): void {
  loadTestEnv();
  execSync('npx prisma migrate deploy', { stdio: 'inherit', env: process.env });
}
