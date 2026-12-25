import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DatabaseService } from '../src/database/database.service.js';
import { createTestApp, loginAsAdmin, resetDatabase, seedTestAdmin } from './utils/test-app.js';

describe('Events (integration)', () => {
  let app: INestApplication;
  let db: DatabaseService;
  let token: string;
  const http = () => request(app.getHttpServer());
  const auth = () => ({ Authorization: `Bearer ${token}` });

  const baseEvent = {
    title: 'DevFest Tashkent',
    about: 'Annual developer conference',
    coverImage: 'https://cdn.example.com/images/devfest.png',
    startDate: '2026-05-01T09:00:00.000Z',
    endDate: '2026-05-02T18:00:00.000Z',
    descriptions: [
      { type: 'TEXT', data: { content: '<p>Talks and workshops</p>' } },
      { type: 'IMAGE', data: { url: 'https://cdn.example.com/stage.png', alt: 'Stage' } },
    ],
  };

  async function createEvent(slug: string, extra: object = {}) {
    const res = await http()
      .post('/api/v1/admin/events')
      .set(auth())
      .send({ ...baseEvent, slug, ...extra })
      .expect(201);
    return res.body;
  }

  beforeAll(async () => {
    ({ app, db } = await createTestApp());
  });

  beforeEach(async () => {
    await resetDatabase(db);
    await seedTestAdmin(db);
    token = await loginAsAdmin(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('rejects admin event endpoints without a token', async () => {
    await http().get('/api/v1/admin/events').expect(401);
    await http().post('/api/v1/admin/events').send(baseEvent).expect(401);
  });

  it('return 409 when slug already exists', async () => {
    await createEvent('dev-fest-tashkent');
    const res = await http()
      .post('/api/v1/admin/events')
      .set(auth())
      .send({ ...baseEvent, slug: 'dev-fest-tashkent' });

    expect(res.status).toBe(409);
    expect(res.body.message).toMatch('already exists');
  });

  it('creates an INACTIVE event with ordered descriptions', async () => {
    const event = await createEvent('devfest-2026');
    expect(event).toMatchObject({
      status: 'INACTIVE',
      startDate: baseEvent.startDate,
      endDate: baseEvent.endDate,
      coverImage: baseEvent.coverImage,
    });
    expect(event.descriptions.map((d: any) => d.position)).toEqual([1, 2]);
  });

  it('validates dates', async () => {
    const res = await http()
      .post('/api/v1/admin/events')
      .set(auth())
      .send({ ...baseEvent, slug: 'bad-dates', endDate: '2026-04-01T00:00:00.000Z' })
      .expect(400);
    expect(res.body.message).toBe('endDate must not be earlier than startDate');

    await http()
      .post('/api/v1/admin/events')
      .set(auth())
      .send({ ...baseEvent, slug: 'bad-date', startDate: 'not-a-date' })
      .expect(400);
    expect(await db.event.count()).toBe(0);

    const event = await createEvent('dates');
    await http()
      .patch(`/api/v1/admin/events/${event.id}`)
      .set(auth())
      .send({ startDate: '2026-06-01T00:00:00.000Z' })
      .expect(400);
  });

  it('updates fields and descriptions, clears nullable fields, and deletes with cascade', async () => {
    const event = await createEvent('update-me');
    const updated = await http()
      .patch(`/api/v1/admin/events/${event.id}`)
      .set(auth())
      .send({
        title: 'Renamed',
        endDate: null,
        coverImage: null,
        descriptions: [{ type: 'CODE', data: { language: 'go', code: 'fmt.Println()' } }],
      })
      .expect(200);
    expect(updated.body).toMatchObject({ title: 'Renamed', endDate: null, coverImage: null });
    expect(updated.body.descriptions).toHaveLength(1);
    expect(await db.eventDescription.count()).toBe(1);

    await http().delete(`/api/v1/admin/events/${event.id}`).set(auth()).expect(204);
    expect(await db.eventDescription.count()).toBe(0);
  });

  it('rolls back the whole update when it fails part-way', async () => {
    const event = await createEvent('keep-event');
    await createEvent('other-event');
    await http()
      .patch(`/api/v1/admin/events/${event.id}`)
      .set(auth())
      .send({ slug: 'other-event', descriptions: [baseEvent.descriptions[0]] })
      .expect(409);
    expect(await db.eventDescription.count({ where: { eventId: event.id } })).toBe(2);
  });

  it('only exposes ACTIVE events publicly', async () => {
    const event = await createEvent('public-event');
    await createEvent('hidden-event');
    await http().get('/api/v1/events/public-event').expect(404);

    await http()
      .patch(`/api/v1/admin/events/${event.id}/status`)
      .set(auth())
      .send({ status: 'ACTIVE' })
      .expect(200);

    const list = await http().get('/api/v1/events').expect(200);
    expect(list.body.data.map((e: any) => e.slug)).toEqual(['public-event']);
    expect(list.body.meta.total).toBe(1);
    const detail = await http().get('/api/v1/events/public-event').expect(200);
    expect(detail.body.descriptions).toHaveLength(2);
    await http().get('/api/v1/events/hidden-event').expect(404);

    const admin = await http().get('/api/v1/admin/events').set(auth()).expect(200);
    expect(admin.body.meta.total).toBe(2);
  });

  it('changes the slug to a free one', async () => {
    const event = await createEvent('old-slug');
    const res = await http()
      .patch(`/api/v1/admin/events/${event.id}`)
      .set(auth())
      .send({ slug: 'new-slug' })
      .expect(200);
    expect(res.body.slug).toBe('new-slug');
    expect((await db.event.findUnique({ where: { id: event.id } }))?.slug).toBe('new-slug');
  });

  it('accepts its own unchanged slug together with other changes', async () => {
    const event = await createEvent('same-slug');
    const res = await http()
      .patch(`/api/v1/admin/events/${event.id}`)
      .set(auth())
      .send({ slug: 'same-slug', title: 'Renamed' })
      .expect(200);
    expect(res.body).toMatchObject({ slug: 'same-slug', title: 'Renamed' });
  });

  it('returns 404 when updating the slug of an unknown event', async () => {
    await http()
      .patch('/api/v1/admin/events/7f1c1f43-4c63-4d1e-9f0a-6f7a0a3b2c11')
      .set(auth())
      .send({ slug: 'free-slug' })
      .expect(404);
  });

  it('returns 409 when updating to a slug used by another event', async () => {
    const event = await createEvent('mine');
    await createEvent('theirs');
    const res = await http()
      .patch(`/api/v1/admin/events/${event.id}`)
      .set(auth())
      .send({ slug: 'theirs' })
      .expect(409);
    expect(res.body.message).toMatch('already exists');
    expect((await db.event.findUnique({ where: { id: event.id } }))?.slug).toBe('mine');
  });
});
