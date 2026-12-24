import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatabaseService } from '../src/database/database.service.js';
import { MailService } from '../src/mail/mail.service.js';
import { SUBSCRIBED_RESPONSE, SubscribersService } from '../src/subscribers/subscribers.service.js';
import { createTestApp, resetDatabase } from './utils/test-app.js';
import { SubscriberStatus } from '../src/generated/prisma/enums.js';
import { hashPassword } from '../src/admins/password.js';

const EMAIL = 'visitor@example.com';
const GENERIC = {
  message: 'If this email address can be subscribed, a confirmation email has been sent.',
};

describe('Subscribers (integration)', () => {
  let app: INestApplication;
  let db: DatabaseService;
  const mail = { send: vi.fn() };
  const http = () => request(app.getHttpServer());

  const lastConfirmToken = () =>
    /confirm\?token=([A-Za-z0-9_-]+)/.exec(mail.send.mock.lastCall![0].text)![1];

  /** Pretends the last confirmation email was sent `seconds` earlier. */
  async function ageToken(seconds: number) {
    const sub = await db.subscriber.findUniqueOrThrow({ where: { email: EMAIL } });
    await db.subscriber.update({
      where: { email: EMAIL },
      data: {
        verificationTokenExpiresAt: new Date(
          sub.verificationTokenExpiresAt!.getTime() - seconds * 1000,
        ),
      },
    });
  }

  beforeAll(async () => {
    ({ app, db } = await createTestApp((builder) =>
      builder.overrideProvider(MailService).useValue(mail),
    ));
  });

  beforeEach(async () => {
    await resetDatabase(db);
    mail.send.mockReset().mockResolvedValue(undefined);
  });

  afterAll(async () => {
    await app.close();
  });

  async function createAdmin() {
    let email = process.env.ADMIN_EMAIL as string;
    let password = process.env.ADMIN_PASSWORD;

    let hashedPassword = await hashPassword(password as string);

    await db.admin.create({ data: { email, password: hashedPassword } })
  };

  async function getToken() {
    let email = process.env.ADMIN_EMAIL;
    let password = process.env.ADMIN_PASSWORD;

    const res = await http()
      .post('/api/v1/admin/auth/login')
      .send({ email, password });


    return res.body.accessToken
  };



  async function getAllSubscribers(token: string) {
    return await http()
      .get(`/api/v1/admin/subscribers/active`)
      .set('Authorization', `Bearer ${token}`)
  };

  it('subscribes, re-sends with a fresh token, confirms and unsubscribes', async () => {
    // 1. Subscribe (email is normalized).
    const res = await http()
      .post('/api/v1/subscribers')
      .send({ email: '  Visitor@Example.COM ' })
      .expect(202);
    expect(res.body).toEqual(GENERIC);
    const firstToken = lastConfirmToken();
    let sub = await db.subscriber.findUniqueOrThrow({ where: { email: EMAIL } });
    expect(sub.status).toBe('PENDING');
    expect(sub.verificationToken).not.toBe(firstToken); // only the hash is stored

    // 2. Pressing subscribe again immediately: cooldown, no new email.
    await http().post('/api/v1/subscribers').send({ email: EMAIL }).expect(202, GENERIC);
    expect(mail.send).toHaveBeenCalledTimes(1);

    // 3. "Didn't get the email?" a few minutes later: new token + expiry + new email.
    await ageToken(120);
    const before = await db.subscriber.findUniqueOrThrow({ where: { email: EMAIL } });
    await http().post('/api/v1/subscribers').send({ email: EMAIL }).expect(202, GENERIC);
    expect(mail.send).toHaveBeenCalledTimes(2);
    const secondToken = lastConfirmToken();
    sub = await db.subscriber.findUniqueOrThrow({ where: { email: EMAIL } });
    expect(secondToken).not.toBe(firstToken);
    expect(sub.verificationToken).not.toBe(before.verificationToken);
    expect(sub.verificationTokenExpiresAt!.getTime()).toBeGreaterThan(
      before.verificationTokenExpiresAt!.getTime(),
    );
    expect(await db.subscriber.count()).toBe(1);

    // 4. The old link no longer works; the new one confirms.
    await http().get(`/api/v1/subscribers/confirm?token=${firstToken}`).expect(400);
    await http()
      .get(`/api/v1/subscribers/confirm?token=${secondToken}`)
      .expect(200, { message: 'Your subscription has been confirmed.' });
    sub = await db.subscriber.findUniqueOrThrow({ where: { email: EMAIL } });
    expect(sub).toMatchObject({ status: 'ACTIVE', verificationToken: null });
    expect(sub.subscribedAt).toBeInstanceOf(Date);
    await http().get(`/api/v1/subscribers/confirm?token=${secondToken}`).expect(400);

    // 5. Subscribing again while ACTIVE: already-subscribed response, no email.
    await http()
      .post('/api/v1/subscribers')
      .send({ email: EMAIL })
      .expect(202, SUBSCRIBED_RESPONSE);
    expect(mail.send).toHaveBeenCalledTimes(2);

    // 6. Unsubscribe with the signed link token (as used in notification emails).
    const unsubscribeUrl = new URL(app.get(SubscribersService).buildUnsubscribeUrl(sub.id));
    const token = unsubscribeUrl.searchParams.get('token')!;
    await http()
      .get('/api/v1/subscribers/unsubscribe')
      .query({ token })
      .expect(200, { message: 'You have been unsubscribed.' });
    sub = await db.subscriber.findUniqueOrThrow({ where: { email: EMAIL } });
    expect(sub.status).toBe('UNSUBSCRIBED');
    expect(sub.unsubscribedAt).toBeInstanceOf(Date);
    await http().get('/api/v1/subscribers/unsubscribe').query({ token }).expect(200);

    // 7. Re-subscribing requires confirmation again.
    await http().post('/api/v1/subscribers').send({ email: EMAIL }).expect(202, GENERIC);
    sub = await db.subscriber.findUniqueOrThrow({ where: { email: EMAIL } });
    expect(sub.status).toBe('PENDING');
  });

  it('rejects an expired confirmation token', async () => {
    await http().post('/api/v1/subscribers').send({ email: EMAIL }).expect(202);
    const token = lastConfirmToken();
    await ageToken(25 * 3600);
    await http().get(`/api/v1/subscribers/confirm?token=${token}`).expect(400);
    expect((await db.subscriber.findUniqueOrThrow({ where: { email: EMAIL } })).status).toBe(
      'PENDING',
    );
  });

  it('validates input and never exposes subscriber data', async () => {
    await http().post('/api/v1/subscribers').send({ email: 'not-an-email' }).expect(400);
    await http().post('/api/v1/subscribers').send({ email: EMAIL, status: 'ACTIVE' }).expect(400);
    await http().get('/api/v1/subscribers/confirm').expect(400);
    await http().get('/api/v1/subscribers/confirm?token=short').expect(400);
    await http().get('/api/v1/subscribers/unsubscribe?token=forged.token').expect(400);
    await http().get('/api/v1/subscribers').expect(404);
  });

  it('returns 503 when the confirmation email cannot be sent, and allows an immediate retry', async () => {
    mail.send.mockRejectedValueOnce(new Error('provider down'));
    const res = await http().post('/api/v1/subscribers').send({ email: EMAIL }).expect(503);
    expect(res.body.message).toBe(
      'The confirmation email could not be sent. Please try again later.',
    );

    await http().post('/api/v1/subscribers').send({ email: EMAIL }).expect(202);
    expect(mail.send).toHaveBeenCalledTimes(2);
  });

  it('returns 401 to get all subscribers for non-admins', async () => {
    const res = await getAllSubscribers('invalid-token');

    expect(res.status).toBe(401);
  });

  it('returns all subscribers for admin', async () => {
    await db.subscriber.create({ data: { email: "someone@gmail.com", status: SubscriberStatus.ACTIVE } });

    await createAdmin();

    let token = await getToken();

    const res = await getAllSubscribers(token);

    expect(res.status).toBe(200)
    expect(res.body.data).toEqual([{ id: expect.any(String), email: 'someone@gmail.com' }]);
    expect(res.body.meta).toEqual({ page: 1, limit: 10, total: 1, totalPages: 1 });
  })
});
