// Prisma 7 configuration. The datasource URL lives here (not in schema.prisma).
// ENV_FILE lets tooling point Prisma at another env file, e.g. `.env.test`
// for the isolated test database. Defaults to `.env`.
import { config } from 'dotenv';
import { defineConfig } from 'prisma/config';

config({ path: process.env.ENV_FILE ?? '.env', quiet: true });

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx prisma/seed.ts',
  },
  datasource: {
    url: process.env.DATABASE_URL,
  },
});
