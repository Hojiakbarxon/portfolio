import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatabaseService } from '../src/database/database.service.js';
import { MailService } from '../src/mail/mail.service.js';
import { createTestApp, loginAsAdmin, resetDatabase, seedTestAdmin } from './utils/test-app.js';

describe('Notifications (integration)', () => {
  let app: INestApplication;
  let db: DatabaseService;
  let token: string;
  const mail = { send: vi.fn() };
  const http = () => request(app.getHttpServer());
  const auth = () => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    ({ app, db } = await createTestApp((builder) =>
      builder.overrideProvider(MailService).useValue(mail),
    ));
  });

  beforeEach(async () => {
    await resetDatabase(db);
    await seedTestAdmin(db);
    token = await loginAsAdmin(app);
    mail.send.mockReset().mockResolvedValue(undefined);
    await db.subscriber.createMany({
      data: [
        { email: 'active1@example.com', status: 'ACTIVE', subscribedAt: new Date() },
        { email: 'active2@example.com', status: 'ACTIVE', subscribedAt: new Date() },
        { email: 'pending@example.com', status: 'PENDING' },
        { email: 'gone@example.com', status: 'UNSUBSCRIBED', unsubscribedAt: new Date() },
      ],
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('requires admin authentication', async () => {
    await http()
      .post('/api/v1/admin/notifications')
      .send({ type: 'POST', resourceId: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d' })
      .expect(401);
  });

  it('validates the type and UUID, and does not accept a client URL', async () => {
    await http()
      .post('/api/v1/admin/notifications')
      .set(auth())
      .send({ type: 'NEWS', resourceId: 'x' })
      .expect(400);
    await http()
      .post('/api/v1/admin/notifications')
      .set(auth())
      .send({
        type: 'POST',
        resourceId: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d',
        url: 'https://evil.example',
      })
      .expect(400);
  });

  it('returns 404 for a missing resource and 400 for an inactive one', async () => {
    await http()
      .post('/api/v1/admin/notifications')
      .set(auth())
      .send({ type: 'EVENT', resourceId: '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d' })
      .expect(404);

    const draft = await db.post.create({ data: { title: 'Draft', slug: 'draft', about: 'A' } });
    await http()
      .post('/api/v1/admin/notifications')
      .set(auth())
      .send({ type: 'POST', resourceId: draft.id })
      .expect(400);
    expect(mail.send).not.toHaveBeenCalled();
  });

  it('emails only ACTIVE subscribers with a backend-built link and unsubscribe link', async () => {
    const project = await db.project.create({
      data: {
        title: 'Portfolio API',
        slug: 'portfolio-api',
        about: 'A',
        status: 'ACTIVE',
        publishedAt: new Date(),
      },
    });

    const res = await http()
      .post('/api/v1/admin/notifications')
      .set(auth())
      .send({ type: 'PROJECT', resourceId: project.id })
      .expect(200);

    expect(res.body).toEqual({
      type: 'PROJECT',
      resourceId: project.id,
      title: 'Portfolio API',
      url: 'http://localhost:5173/projects/portfolio-api',
      recipients: 2,
      sent: 2,
    });
    const recipients = mail.send.mock.calls.map((call) => call[0].to).sort();
    expect(recipients).toEqual(['active1@example.com', 'active2@example.com']);
    const email = mail.send.mock.calls[0][0];
    expect(email.subject).toBe('New project from Hojiakbar!');
    expect(email.html).toContain('http://localhost:5173/projects/portfolio-api');
    expect(email.html).toMatch(/subscription\/unsubscribe\?token=/);

    // The unsubscribe link in the email actually works.
    const unsubscribeToken = decodeURIComponent(
      /unsubscribe\?token=([^"&\s]+)/.exec(email.text)![1],
    );
    await http()
      .get('/api/v1/subscribers/unsubscribe')
      .query({ token: unsubscribeToken })
      .expect(200);
    expect(await db.subscriber.count({ where: { status: 'ACTIVE' } })).toBe(1);
  });

  it('activating content does not send emails by itself', async () => {
    const post = await db.post.create({ data: { title: 'T', slug: 't', about: 'A' } });
    await http()
      .patch(`/api/v1/admin/posts/${post.id}/status`)
      .set(auth())
      .send({ status: 'ACTIVE' })
      .expect(200);
    expect(mail.send).not.toHaveBeenCalled();
  });

  it('returns 502 when delivery fails', async () => {
    const event = await db.event.create({
      data: { title: 'E', slug: 'e', about: 'A', startDate: new Date(), status: 'ACTIVE' },
    });
    mail.send.mockRejectedValue(new Error('provider down'));
    const res = await http()
      .post('/api/v1/admin/notifications')
      .set(auth())
      .send({ type: 'EVENT', resourceId: event.id })
      .expect(502);
    expect(res.body.message).toBe('Email delivery failed for 2 of 2 subscribers (0 sent).');
  });
});
