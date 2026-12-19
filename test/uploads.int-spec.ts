import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DatabaseService } from '../src/database/database.service.js';
import { R2Service } from '../src/storage/r2.service.js';
import { MP3, PDF, PNG, SVG, TEXT } from './utils/sample-files.js';
import { createTestApp, loginAsAdmin, resetDatabase, seedTestAdmin } from './utils/test-app.js';

describe('Uploads and CV (integration)', () => {
  let app: INestApplication;
  let db: DatabaseService;
  let token: string;
  const r2 = {
    putObject: vi.fn(),
    deleteObject: vi.fn(),
    publicUrl: vi.fn((key: string) => `https://pub.example.r2.dev/${key}`),
  };
  const http = () => request(app.getHttpServer());
  const auth = () => ({ Authorization: `Bearer ${token}` });

  beforeAll(async () => {
    ({ app, db } = await createTestApp((builder) =>
      builder.overrideProvider(R2Service).useValue(r2),
    ));
  });

  beforeEach(async () => {
    await resetDatabase(db);
    await seedTestAdmin(db);
    token = await loginAsAdmin(app);
    r2.putObject.mockReset().mockResolvedValue(undefined);
    r2.deleteObject.mockReset().mockResolvedValue(undefined);
  });

  afterAll(async () => {
    await app.close();
  });

  it('requires admin authentication for every upload endpoint', async () => {
    for (const path of ['images', 'audios', 'cv']) {
      await http().post(`/api/v1/admin/uploads/${path}`).attach('file', PNG, 'a.png').expect(401);
    }
    expect(r2.putObject).not.toHaveBeenCalled();
  });

  it('uploads an image to images/ and returns its key and URL', async () => {
    const res = await http()
      .post('/api/v1/admin/uploads/images')
      .set(auth())
      .attach('file', PNG, { filename: 'diagram.png', contentType: 'image/png' })
      .expect(201);
    expect(res.body.key).toMatch(/^images\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.png$/);
    expect(res.body).toMatchObject({
      url: `https://pub.example.r2.dev/${res.body.key}`,
      contentType: 'image/png',
      size: PNG.length,
    });
    expect(r2.putObject).toHaveBeenCalledWith(res.body.key, expect.any(Buffer), 'image/png');
  });

  it('uploads audio to audios/', async () => {
    const res = await http()
      .post('/api/v1/admin/uploads/audios')
      .set(auth())
      .attach('file', MP3, { filename: 'talk.mp3', contentType: 'audio/mpeg' })
      .expect(201);
    expect(res.body.key).toMatch(/^audios\/.+\.mp3$/);
  });

  it('rejects missing, disallowed, spoofed and oversized files', async () => {
    await http().post('/api/v1/admin/uploads/images').set(auth()).expect(400);
    await http()
      .post('/api/v1/admin/uploads/images')
      .set(auth())
      .attach('file', SVG, { filename: 'logo.svg', contentType: 'image/svg+xml' })
      .expect(400);
    await http()
      .post('/api/v1/admin/uploads/images')
      .set(auth())
      .attach('file', TEXT, { filename: 'fake.png', contentType: 'image/png' })
      .expect(400);
    await http()
      .post('/api/v1/admin/uploads/images')
      .set(auth())
      .attach('file', PNG, { filename: 'a.png', contentType: 'image/png' })
      .attach('other', PNG, { filename: 'b.png', contentType: 'image/png' })
      .expect(400);

    const tooBig = Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)]);
    const res = await http()
      .post('/api/v1/admin/uploads/images')
      .set(auth())
      .attach('file', tooBig, { filename: 'big.png', contentType: 'image/png' })
      .expect(413);
    expect(res.body.statusCode).toBe(413);
    expect(r2.putObject).not.toHaveBeenCalled();
  });

  it('returns 502 when R2 fails', async () => {
    r2.putObject.mockRejectedValue(new Error('down'));
    await http()
      .post('/api/v1/admin/uploads/images')
      .set(auth())
      .attach('file', PNG, { filename: 'a.png', contentType: 'image/png' })
      .expect(502);
  });

  it('manages CV versions: PDF only, one active CV, public endpoint returns the latest', async () => {
    await http().get('/api/v1/cv').expect(404);

    await http()
      .post('/api/v1/admin/uploads/cv')
      .set(auth())
      .attach('file', PNG, { filename: 'cv.png', contentType: 'image/png' })
      .expect(400);

    const first = await http()
      .post('/api/v1/admin/uploads/cv')
      .set(auth())
      .attach('file', PDF, { filename: 'cv.pdf', contentType: 'application/pdf' })
      .expect(201);
    expect(first.body).toMatchObject({ version: 1, status: 'ACTIVE' });
    expect(first.body.fileKey).toMatch(/^cv\/.+\.pdf$/);

    const second = await http()
      .post('/api/v1/admin/uploads/cv')
      .set(auth())
      .attach('file', PDF, { filename: 'cv-2026.pdf', contentType: 'application/pdf' })
      .expect(201);
    expect(second.body.version).toBe(2);

    const documents = await db.cvDocument.findMany({ orderBy: { version: 'asc' } });
    expect(documents.map((d) => [d.version, d.status])).toEqual([
      [1, 'INACTIVE'],
      [2, 'ACTIVE'],
    ]);

    const cv = await http().get('/api/v1/cv').expect(200);
    expect(cv.body).toMatchObject({
      version: 2,
      fileKey: second.body.fileKey,
      url: `https://pub.example.r2.dev/${second.body.fileKey}`,
    });
  });

  it('enforces a single ACTIVE CV at the database level', async () => {
    await db.cvDocument.create({ data: { fileKey: 'cv/a.pdf', version: 1, status: 'ACTIVE' } });
    await expect(
      db.cvDocument.create({ data: { fileKey: 'cv/b.pdf', version: 2, status: 'ACTIVE' } }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });
});
