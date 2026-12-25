import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DatabaseService } from '../src/database/database.service.js';
import { createTestApp, loginAsAdmin, resetDatabase, seedTestAdmin } from './utils/test-app.js';

const descriptions = [
  { type: 'TEXT', data: { content: '<h2>Intro</h2><p>JWT</p><script>alert(1)</script>' } },
  {
    type: 'IMAGE',
    data: { url: 'https://cdn.example.com/a.png', alt: 'Diagram', caption: 'Parts' },
  },
  { type: 'CODE', data: { language: 'typescript', code: 'const t = sign();\n  // keep' } },
  {
    type: 'IMAGE_GALLERY',
    data: {
      layout: 'HORIZONTAL',
      images: [
        { url: 'https://cdn.example.com/1.png', alt: 'One' },
        { url: 'https://cdn.example.com/2.png', alt: 'Two' },
      ],
    },
  },
  {
    type: 'VIDEO',
    data: { provider: 'YOUTUBE', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
  },
  { type: 'AUDIO', data: { url: 'https://cdn.example.com/a.mp3', mimeType: 'audio/mpeg' } },
];

describe('Posts (integration)', () => {
  let app: INestApplication;
  let db: DatabaseService;
  let token: string;
  const http = () => request(app.getHttpServer());
  const auth = () => ({ Authorization: `Bearer ${token}` });

  async function createPost(slug: string, extra: object = {}) {
    const res = await http()
      .post('/api/v1/admin/posts')
      .set(auth())
      .send({ title: `Post ${slug}`, slug, about: 'About', descriptions, ...extra })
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

  it('rejects admin post endpoints without a token', async () => {
    await http().get('/api/v1/admin/posts').expect(401);
    await http().post('/api/v1/admin/posts').send({}).expect(401);
    await http().delete('/api/v1/admin/posts/7f1c1f43-4c63-4d1e-9f0a-6f7a0a3b2c11').expect(401);
  });

  it('returns 409 for existed slug', async () => {
    await createPost('hashing');
    const res = await http()
      .post('/api/v1/admin/posts')
      .set(auth())
      .send({ title: `Post hashing`, slug: 'hashing', about: 'About', descriptions });

    let posts = await db.post.findMany();

    expect(res.status).toBe(409);
    expect(res.body.message).toMatch('already exists');
    expect(posts.length).toBe(1);
  });
  it('creates an INACTIVE post with ordered, sanitized descriptions', async () => {
    const post = await createPost('understanding-jwt');
    expect(post.status).toBe('INACTIVE');
    expect(post.publishedAt).toBeNull();
    expect(post.descriptions.map((d: any) => [d.position, d.type])).toEqual([
      [1, 'TEXT'],
      [2, 'IMAGE'],
      [3, 'CODE'],
      [4, 'IMAGE_GALLERY'],
      [5, 'VIDEO'],
      [6, 'AUDIO'],
    ]);
    expect(post.descriptions[0].data.content).toBe('<h2>Intro</h2><p>JWT</p>');
    expect(post.descriptions[2].data.code).toBe('const t = sign();\n  // keep');
  });

  it('does not create anything when a block is invalid', async () => {
    const res = await http()
      .post('/api/v1/admin/posts')
      .set(auth())
      .send({
        title: 'Bad',
        slug: 'bad',
        about: 'A',
        descriptions: [descriptions[0], { type: 'IMAGE', data: { url: 'https://x.io/a.png' } }],
      })
      .expect(400);
    expect(res.body.message).toContain('descriptions.1.data.alt should not be empty');
    expect(await db.post.count()).toBe(0);
    expect(await db.postDescription.count()).toBe(0);
  });

  it('rejects protected fields and duplicate slugs', async () => {
    await http()
      .post('/api/v1/admin/posts')
      .set(auth())
      .send({ title: 'T', slug: 's', about: 'A', status: 'ACTIVE', id: 'x' })
      .expect(400);
    await createPost('taken');
    const res = await http()
      .post('/api/v1/admin/posts')
      .set(auth())
      .send({ title: 'T', slug: 'taken', about: 'A' })
      .expect(409);
    expect(res.body.message).toBe('A post with this slug already exists');
  });

  it('lists, reads, updates and deletes posts as admin', async () => {
    const post = await createPost('first');
    await createPost('second');

    const list = await http().get('/api/v1/admin/posts?limit=1').set(auth()).expect(200);
    expect(list.body.meta).toEqual({ page: 1, limit: 1, total: 2, totalPages: 2 });

    await http().get(`/api/v1/admin/posts/${post.id}`).set(auth()).expect(200);
    await http().get('/api/v1/admin/posts/not-a-uuid').set(auth()).expect(400);
    await http()
      .get('/api/v1/admin/posts/7f1c1f43-4c63-4d1e-9f0a-6f7a0a3b2c11')
      .set(auth())
      .expect(404);

    const updated = await http()
      .patch(`/api/v1/admin/posts/${post.id}`)
      .set(auth())
      .send({ title: 'Renamed', descriptions: [descriptions[2], descriptions[0]] })
      .expect(200);
    expect(updated.body.title).toBe('Renamed');
    expect(updated.body.descriptions.map((d: any) => [d.position, d.type])).toEqual([
      [1, 'CODE'],
      [2, 'TEXT'],
    ]);

    // Omitting descriptions keeps the blocks.
    const aboutOnly = await http()
      .patch(`/api/v1/admin/posts/${post.id}`)
      .set(auth())
      .send({ about: 'New about' })
      .expect(200);
    expect(aboutOnly.body.descriptions).toHaveLength(2);

    await http()
      .patch(`/api/v1/admin/posts/${post.id}`)
      .set(auth())
      .send({ title: null })
      .expect(400);
    await http()
      .patch(`/api/v1/admin/posts/${post.id}`)
      .set(auth())
      .send({ createdAt: '2020-01-01' })
      .expect(400);

    await http().delete(`/api/v1/admin/posts/${post.id}`).set(auth()).expect(204);
    expect(await db.postDescription.count({ where: { postId: post.id } })).toBe(0);
    await http().delete(`/api/v1/admin/posts/${post.id}`).set(auth()).expect(404);
  });

  it('rolls back the whole update when it fails part-way', async () => {
    const post = await createPost('keep-me');
    await createPost('other');

    // Blocks are replaced first, then the slug update fails (duplicate).
    await http()
      .patch(`/api/v1/admin/posts/${post.id}`)
      .set(auth())
      .send({ title: 'Changed', slug: 'other', descriptions: [descriptions[2]] })
      .expect(409);

    const stored = await db.post.findUnique({
      where: { id: post.id },
      include: { descriptions: { orderBy: { position: 'asc' } } },
    });
    expect(stored?.title).toBe('Post keep-me');
    expect(stored?.descriptions).toHaveLength(descriptions.length);
  });

  it('handles status changes and only exposes ACTIVE posts publicly', async () => {
    const post = await createPost('public-post');
    await createPost('draft-post');

    expect((await http().get('/api/v1/posts').expect(200)).body.data).toEqual([]);
    await http().get('/api/v1/posts/public-post').expect(404);

    const activated = await http()
      .patch(`/api/v1/admin/posts/${post.id}/status`)
      .set(auth())
      .send({ status: 'ACTIVE' })
      .expect(200);
    const publishedAt = activated.body.publishedAt;
    expect(publishedAt).not.toBeNull();

    const list = await http().get('/api/v1/posts').expect(200);
    expect(list.body.data.map((p: any) => p.slug)).toEqual(['public-post']);
    expect(list.body.data[0]).not.toHaveProperty('status');
    const detail = await http().get('/api/v1/posts/public-post').expect(200);
    expect(detail.body.descriptions.map((d: any) => d.position)).toEqual([1, 2, 3, 4, 5, 6]);
    await http().get('/api/v1/posts/draft-post').expect(404);

    await http()
      .patch(`/api/v1/admin/posts/${post.id}/status`)
      .set(auth())
      .send({ status: 'INACTIVE' })
      .expect(200);
    await http().get('/api/v1/posts/public-post').expect(404);

    const reactivated = await http()
      .patch(`/api/v1/admin/posts/${post.id}/status`)
      .set(auth())
      .send({ status: 'ACTIVE' })
      .expect(200);
    expect(reactivated.body.publishedAt).toBe(publishedAt);

    await http()
      .patch(`/api/v1/admin/posts/${post.id}/status`)
      .set(auth())
      .send({ status: 'PUBLISHED' })
      .expect(400);
  });

  it('validates pagination parameters', async () => {
    await http().get('/api/v1/posts?page=0').expect(400);
    await http().get('/api/v1/posts?limit=500').expect(400);
  });

  it('changes the slug to a free one', async () => {
    const post = await createPost('old-slug');
    const res = await http()
      .patch(`/api/v1/admin/posts/${post.id}`)
      .set(auth())
      .send({ slug: 'new-slug' })
      .expect(200);
    expect(res.body.slug).toBe('new-slug');
    expect((await db.post.findUnique({ where: { id: post.id } }))?.slug).toBe('new-slug');
  });

  it('accepts its own unchanged slug together with other changes', async () => {
    const post = await createPost('same-slug');
    const res = await http()
      .patch(`/api/v1/admin/posts/${post.id}`)
      .set(auth())
      .send({ slug: 'same-slug', title: 'Renamed' })
      .expect(200);
    expect(res.body).toMatchObject({ slug: 'same-slug', title: 'Renamed' });
  });

  it('returns 404 when updating the slug of an unknown post', async () => {
    await http()
      .patch('/api/v1/admin/posts/7f1c1f43-4c63-4d1e-9f0a-6f7a0a3b2c11')
      .set(auth())
      .send({ slug: 'free-slug' })
      .expect(404);
  });

  it('returns 409 when updating to a slug used by another post', async () => {
    const post = await createPost('mine');
    await createPost('theirs');
    const res = await http()
      .patch(`/api/v1/admin/posts/${post.id}`)
      .set(auth())
      .send({ slug: 'theirs' })
      .expect(409);
    expect(res.body.message).toMatch('already exists');
    expect((await db.post.findUnique({ where: { id: post.id } }))?.slug).toBe('mine');
  });
});
