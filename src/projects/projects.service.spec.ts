import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import { Prisma } from '../generated/prisma/client.js';
import { asDatabaseService, createMockDatabase } from '../../test/utils/mock-database.js';
import { ProjectsService } from './projects.service.js';

const ID = 'a7b8c9d0-1e2f-4a3b-8c4d-5e6f7a8b9c0d';
const prismaError = (code: string) =>
  new Prisma.PrismaClientKnownRequestError(code, { code, clientVersion: '7' });

describe('ProjectsService', () => {
  let db: ReturnType<typeof createMockDatabase>;
  let service: ProjectsService;

  beforeEach(() => {
    db = createMockDatabase();
    service = new ProjectsService(asDatabaseService(db));
  });

  it('lists only ACTIVE projects, newest first', async () => {
    db.project.findMany.mockResolvedValue([]);
    db.project.count.mockResolvedValue(0);
    await service.findPublished({ page: 1, limit: 10 });
    const args = db.project.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ status: 'ACTIVE' });
    expect(args.orderBy).toEqual([{ publishedAt: 'desc' }, { id: 'desc' }]);
    expect(args.select.status).toBeUndefined();
  });

  it('returns 404 for an inactive or unknown slug', async () => {
    db.project.findFirst.mockResolvedValue(null);
    await expect(service.findPublishedBySlug('draft')).rejects.toBeInstanceOf(NotFoundException);
    expect(db.project.findFirst.mock.calls[0][0].where).toEqual({
      slug: 'draft',
      status: 'ACTIVE',
    });
  });

  it('creates a project without an explicit status (database default INACTIVE)', async () => {
    db.project.create.mockResolvedValue({ id: ID });
    await service.create({
      title: 'Portfolio',
      slug: 'portfolio',
      about: 'My site',
      githubUrl: 'https://github.com/user/portfolio',
    });
    const { data } = db.project.create.mock.calls[0][0];
    expect(data.status).toBeUndefined();
    expect(data).toMatchObject({
      githubUrl: 'https://github.com/user/portfolio',
      productionUrl: null,
      description: null,
      coverImage: null,
    });
  });

  it('maps a duplicate slug to 409', async () => {
    db.project.create.mockRejectedValue(prismaError('P2002'));
    await expect(service.create({ title: 'T', slug: 'taken', about: 'A' })).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('updates only the submitted fields and can clear nullable ones', async () => {
    db.project.update.mockResolvedValue({ id: ID });
    await service.update(ID, { title: 'New', productionUrl: null });
    expect(db.project.update.mock.calls[0][0]).toEqual({
      where: { id: ID },
      data: {
        title: 'New',
        slug: undefined,
        about: undefined,
        description: undefined,
        coverImage: undefined,
        githubUrl: undefined,
        productionUrl: null,
      },
    });
  });

  it('returns 404 when updating or deleting an unknown project', async () => {
    db.project.update.mockRejectedValue(prismaError('P2025'));
    db.project.delete.mockRejectedValue(prismaError('P2025'));
    await expect(service.update(ID, { title: 'x' })).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.remove(ID)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('activates, deactivates and re-activates while preserving publishedAt', async () => {
    const original = new Date('2026-02-01T00:00:00Z');
    db.project.findUnique
      .mockResolvedValueOnce({ publishedAt: null })
      .mockResolvedValueOnce({ publishedAt: original })
      .mockResolvedValueOnce({ publishedAt: original });
    db.project.update.mockResolvedValue({ id: ID });

    await service.updateStatus(ID, 'ACTIVE');
    await service.updateStatus(ID, 'INACTIVE');
    await service.updateStatus(ID, 'ACTIVE');

    expect(db.project.update.mock.calls[0][0].data.publishedAt).toBeInstanceOf(Date);
    expect(db.project.update.mock.calls[1][0].data).toEqual({
      status: 'INACTIVE',
      publishedAt: original,
    });
    expect(db.project.update.mock.calls[2][0].data).toEqual({
      status: 'ACTIVE',
      publishedAt: original,
    });
  });

  it('deletes a project', async () => {
    db.project.delete.mockResolvedValue({ id: ID });
    await service.remove(ID);
    expect(db.project.delete).toHaveBeenCalledWith({ where: { id: ID } });
  });
});
