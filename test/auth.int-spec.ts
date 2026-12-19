import { describe, it, expect, beforeAll, beforeEach, afterAll } from 'vitest';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { DatabaseService } from '../src/database/database.service.js';
import {
  createTestApp,
  loginAsAdmin,
  resetDatabase,
  seedTestAdmin,
  TEST_ADMIN,
} from './utils/test-app.js';

describe('Admin authentication (integration)', () => {
  let app: INestApplication;
  let db: DatabaseService;

  beforeAll(async () => {
    ({ app, db } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(db);
    await seedTestAdmin(db);
  });

  afterAll(async () => {
    await app.close();
  });

  it('logs in with valid credentials and returns a bearer token', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/admin/auth/login')
      .send({ email: TEST_ADMIN.email.toUpperCase(), password: TEST_ADMIN.password })
      .expect(200);
    expect(res.body).toMatchObject({ tokenType: 'Bearer', expiresIn: expect.any(Number) });
    expect(typeof res.body.accessToken).toBe('string');
  });

  it('returns 401 with a consistent error body for invalid credentials', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/admin/auth/login')
      .send({ email: TEST_ADMIN.email, password: 'wrong-password' })
      .expect(401);
    expect(res.body).toMatchObject({
      statusCode: 401,
      error: 'Unauthorized',
      message: 'Invalid email or password',
      path: '/api/v1/admin/auth/login',
    });
  });

  it('returns 400 for an invalid login body and unknown fields', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/v1/admin/auth/login')
      .send({ email: 'not-an-email', password: 'x', role: 'superadmin' })
      .expect(400);
    expect(res.body.message).toEqual(
      expect.arrayContaining(['email must be an email', 'property role should not exist']),
    );
  });

  it('GET /admin/auth/me returns the admin without the password hash', async () => {
    const token = await loginAsAdmin(app);
    const res = await request(app.getHttpServer())
      .get('/api/v1/admin/auth/me')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(res.body).toEqual({
      id: expect.any(String),
      email: TEST_ADMIN.email,
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
    expect(res.body.password).toBeUndefined();
  });

  it('rejects /admin routes without a token or with a bad token', async () => {
    await request(app.getHttpServer()).get('/api/v1/admin/auth/me').expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/admin/auth/me')
      .set('Authorization', 'Bearer invalid.token.value')
      .expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/admin/auth/me')
      .set('Authorization', 'Basic abc')
      .expect(401);
  });

  it('returns 429 for more than 3 incorrect attempts in one minute', async () => {
    let res;

    for (let i = 0; i < 100; i++) {
      res = await request(app.getHttpServer())
        .post('/api/v1/admin/auth/login')
        .send({ email: 'not-an-email', password: 'x', role: 'superadmin' })
    };

    expect(res?.status).toBe(429);
    expect(res?.body.message).toMatch('Too Many');
  })
});
