/**
 * Creates (or updates the password of) the single administrator account.
 *
 *   npm run seed                      # uses .env
 *   ENV_FILE=.env.test npm run seed   # uses .env.test
 *
 * Reads ADMIN_EMAIL and ADMIN_PASSWORD. The password is stored only as a
 * bcrypt hash (cost 10). If an admin with a different email already exists
 * the script refuses to create a second one.
 */
import { config } from 'dotenv';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client.js';
import { hashPassword } from '../src/admins/password.js';

config({ path: process.env.ENV_FILE ?? '.env', quiet: true });

async function main(): Promise<void> {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) {
    throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD must be set to seed the admin account.');
  }
  if (password.length < 8) {
    throw new Error('ADMIN_PASSWORD must be at least 8 characters long.');
  }

  const prisma = new PrismaClient({
    adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
  });
  try {
    const existing = await prisma.admin.findFirst();
    if (existing && existing.email !== email) {
      throw new Error(
        'An admin account with a different email already exists. Only one admin is supported.',
      );
    }

    const passwordHash = await hashPassword(password);
    await prisma.admin.upsert({
      where: { email },
      create: { email, password: passwordHash },
      update: { password: passwordHash },
    });
    console.log(existing ? 'Admin password updated.' : 'Admin account created.');
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
