import { INestApplication } from '@nestjs/common';
import { Test, TestingModuleBuilder } from '@nestjs/testing';
import request from 'supertest';
import { hashPassword } from '../../src/admins/password.js';
import { AppModule } from '../../src/app.module.js';
import { configureApp } from '../../src/app.setup.js';
import { DatabaseService } from '../../src/database/database.service.js';

export const TEST_ADMIN = { email: 'admin@test.local', password: 'test-admin-password' };

/**
 * Boots the full application against the test database. `customize` lets a
 * test override providers (e.g. mail or R2 clients) before compilation.
 */
export async function createTestApp(
  customize?: (builder: TestingModuleBuilder) => TestingModuleBuilder,
): Promise<{ app: INestApplication; db: DatabaseService }> {
  let builder = Test.createTestingModule({ imports: [AppModule] });
  if (customize) builder = customize(builder);
  const moduleRef = await builder.compile();

  const app = moduleRef.createNestApplication({ logger: false });
  configureApp(app);
  await app.init();
  return { app, db: app.get(DatabaseService) };
}

/** Removes all rows from every application table in the test database. */
export async function resetDatabase(db: DatabaseService): Promise<void> {
  await db.$executeRawUnsafe(
    'TRUNCATE TABLE post_descriptions, posts, event_descriptions, events, projects, cv_documents, subscribers, admins RESTART IDENTITY CASCADE',
  );
}

export async function seedTestAdmin(db: DatabaseService): Promise<void> {
  await db.admin.create({
    data: { email: TEST_ADMIN.email, password: await hashPassword(TEST_ADMIN.password) },
  });
}

/** Logs in as the seeded test admin and returns the bearer token. */
export async function loginAsAdmin(app: INestApplication): Promise<string> {
  const res = await request(app.getHttpServer())
    .post('/api/v1/admin/auth/login')
    .send(TEST_ADMIN)
    .expect(200);
  return res.body.accessToken as string;
}
