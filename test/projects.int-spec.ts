import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DatabaseService } from '../src/database/database.service.js';
import { createTestApp, loginAsAdmin, resetDatabase, seedTestAdmin } from './utils/test-app.js';

describe('Projects (integration)', () => {
  let app: INestApplication;
  let db: DatabaseService;
  let token: string;
  const http = () => request(app.getHttpServer());
  const auth = () => ({ Authorization: `Bearer ${token}` });

  const baseProject = {
    title: 'Portfolio backend',
    about: 'NestJS API for my website',
    description: 'Longer description\nwith details.',
    coverImage: 'https://cdn.example.com/images/cover.png',
    githubUrl: 'https://github.com/example/portfolio',
    productionUrl: 'https://example.com',
  };

  async function createProject(slug: string, extra: object = {}) {
    const res = await http()
      .post('/api/v1/admin/projects')
      .set(auth())
      .send({ ...baseProject, slug, ...extra })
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

  it('rejects admin project endpoints without a token', async () => {
    await http().get('/api/v1/admin/projects').expect(401);
    await http().post('/api/v1/admin/projects').send(baseProject).expect(401);
  });

  it('returns 409 for existed slug', async () => {
    await createProject('reelhouse-movie');
    const res = await http()
      .post('/api/v1/admin/projects')
      .set(auth())
      .send({ ...baseProject, slug: 'reelhouse-movie' });

    let projects = await db.project.findMany();

    expect(res.status).toBe(409);
    expect(res.body.message).toMatch('already exists');
    expect(projects.length).toBe(1);
  });

  it('creates an INACTIVE project and validates URLs', async () => {
    const project = await createProject('portfolio');
    expect(project).toMatchObject({
      ...baseProject,
      slug: 'portfolio',
      status: 'INACTIVE',
      publishedAt: null,
    });

    const res = await http()
      .post('/api/v1/admin/projects')
      .set(auth())
      .send({ ...baseProject, slug: 'bad-url', githubUrl: 'javascript:alert(1)' })
      .expect(400);
    expect(res.body.message).toContain('githubUrl must be a URL address');
    await http()
      .post('/api/v1/admin/projects')
      .set(auth())
      .send({ ...baseProject, slug: 'portfolio' })
      .expect(409);
  });

  it('reads, updates and deletes projects as admin', async () => {
    const project = await createProject('crud');
    await http().get(`/api/v1/admin/projects/${project.id}`).set(auth()).expect(200);
    await http().get('/api/v1/admin/projects/123').set(auth()).expect(400);

    const updated = await http()
      .patch(`/api/v1/admin/projects/${project.id}`)
      .set(auth())
      .send({ title: 'Renamed', productionUrl: null, description: null })
      .expect(200);
    expect(updated.body).toMatchObject({
      title: 'Renamed',
      productionUrl: null,
      description: null,
      githubUrl: baseProject.githubUrl,
    });

    await http()
      .patch(`/api/v1/admin/projects/${project.id}`)
      .set(auth())
      .send({ status: 'ACTIVE' })
      .expect(400);

    await http().delete(`/api/v1/admin/projects/${project.id}`).set(auth()).expect(204);
    await http().get(`/api/v1/admin/projects/${project.id}`).set(auth()).expect(404);
  });

  it('returns 409 for existed slug in update', async () => {
    const project = await createProject('public-project');
    await createProject('public-project-two');

    const response = await http()
      .patch(`/api/v1/admin/projects/${project.id}`)
      .set(auth())
      .send({ slug: 'public-project-two' })

    await http()
      .patch(`/api/v1/admin/projects/${project.id}`)
      .set(auth())
      .send({ slug: "public-project" })


    let projectAfterUpdate = await db.project.findUnique({ where: { id: project.id } });


    expect(response.status).toBe(409)
    expect(response.body.message).toMatch('already exists')

    expect(projectAfterUpdate?.slug).toEqual('public-project')
  })

  it('only exposes ACTIVE projects publicly and preserves publishedAt', async () => {
    const project = await createProject('public-project');
    await createProject('hidden-project');
    await http().get('/api/v1/projects/public-project').expect(404);

    const activated = await http()
      .patch(`/api/v1/admin/projects/${project.id}/status`)
      .set(auth())
      .send({ status: 'ACTIVE' })
      .expect(200);

    const list = await http().get('/api/v1/projects').expect(200);
    expect(list.body.data.map((p: any) => p.slug)).toEqual(['public-project']);
    expect(list.body.data[0]).not.toHaveProperty('status');
    const detail = await http().get('/api/v1/projects/public-project').expect(200);
    expect(detail.body.description).toBe(baseProject.description);
    await http().get('/api/v1/projects/hidden-project').expect(404);

    await http()
      .patch(`/api/v1/admin/projects/${project.id}/status`)
      .set(auth())
      .send({ status: 'INACTIVE' })
      .expect(200);
    expect((await http().get('/api/v1/projects').expect(200)).body.data).toEqual([]);

    const again = await http()
      .patch(`/api/v1/admin/projects/${project.id}/status`)
      .set(auth())
      .send({ status: 'ACTIVE' })
      .expect(200);
    expect(again.body.publishedAt).toBe(activated.body.publishedAt);
  });

  it('changes the slug to a free one', async () => {
    const project = await createProject('old-slug');
    const res = await http()
      .patch(`/api/v1/admin/projects/${project.id}`)
      .set(auth())
      .send({ slug: 'new-slug' })
      .expect(200);
    expect(res.body.slug).toBe('new-slug');
    expect((await db.project.findUnique({ where: { id: project.id } }))?.slug).toBe('new-slug');
  });

  it('accepts its own unchanged slug together with other changes', async () => {
    const project = await createProject('same-slug');
    const res = await http()
      .patch(`/api/v1/admin/projects/${project.id}`)
      .set(auth())
      .send({ slug: 'same-slug', title: 'Renamed' })
      .expect(200);
    expect(res.body).toMatchObject({ slug: 'same-slug', title: 'Renamed' });
  });

  it('returns 404 when updating the slug of an unknown project', async () => {
    await http()
      .patch('/api/v1/admin/projects/7f1c1f43-4c63-4d1e-9f0a-6f7a0a3b2c11')
      .set(auth())
      .send({ slug: 'free-slug' })
      .expect(404);
  });
});
