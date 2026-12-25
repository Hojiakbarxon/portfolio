import { ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import { Prisma } from '../generated/prisma/client.js';
import { asDatabaseService, createMockDatabase } from '../../test/utils/mock-database.js';
import type { ContentBlockDto } from '../content-blocks/dto/content-block.dto.js';
import { PostsService } from './posts.service.js';

const ID = '7f1c1f43-4c63-4d1e-9f0a-6f7a0a3b2c11';
const blocks = [
  { type: 'TEXT', data: { content: '<p>One</p><script>x</script>' } },
  { type: 'CODE', data: { language: 'ts', code: 'two' } },
] as ContentBlockDto[];

function uniqueError() {
  return new Prisma.PrismaClientKnownRequestError('Unique', { code: 'P2002', clientVersion: '7' });
}

describe('PostsService', () => {
  let db: ReturnType<typeof createMockDatabase>;
  let service: PostsService;

  beforeEach(() => {
    db = createMockDatabase();
    service = new PostsService(asDatabaseService(db));
    // By default the record exists (lookup by id) and every slug is free.
    db.post.findUnique.mockImplementation(async ({ where }: any) => (where.id ? { id: ID } : null));
  });

  describe('public queries', () => {
    it('lists only ACTIVE posts, newest first, with pagination', async () => {
      db.post.findMany.mockResolvedValue([{ id: ID }]);
      db.post.count.mockResolvedValue(11);
      const result = await service.findPublished({ page: 2, limit: 5 });

      const args = db.post.findMany.mock.calls[0][0];
      expect(args.where).toEqual({ status: 'ACTIVE' });
      expect(args.orderBy).toEqual([{ publishedAt: 'desc' }, { id: 'desc' }]);
      expect(args).toMatchObject({ skip: 5, take: 5 });
      expect(db.post.count).toHaveBeenCalledWith({ where: { status: 'ACTIVE' } });
      expect(result.meta).toEqual({ page: 2, limit: 5, total: 11, totalPages: 3 });
    });

    it('finds a post by slug only when it is ACTIVE', async () => {
      db.post.findFirst.mockResolvedValue(null);
      await expect(service.findPublishedBySlug('draft')).rejects.toBeInstanceOf(NotFoundException);
      expect(db.post.findFirst.mock.calls[0][0].where).toEqual({ slug: 'draft', status: 'ACTIVE' });
    });
  });

  describe('create', () => {
    it('creates the post with ordered, sanitized blocks in one nested write and no explicit status', async () => {
      db.post.create.mockResolvedValue({ id: ID });
      await service.create({ title: 'T', slug: 't', about: 'A', descriptions: blocks });

      expect(db.post.create).toHaveBeenCalledTimes(1);
      const { data } = db.post.create.mock.calls[0][0];
      expect(data.status).toBeUndefined(); // database default INACTIVE applies
      expect(data.descriptions.create).toEqual([
        { type: 'TEXT', data: { content: '<p>One</p>' }, position: 1 },
        { type: 'CODE', data: { language: 'ts', code: 'two' }, position: 2 },
      ]);
    });

    it('maps a duplicate slug to 409 Conflict', async () => {
      db.post.create.mockRejectedValue(uniqueError());
      await expect(
        service.create({ title: 'T', slug: 'taken', about: 'A' }),
      ).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('update', () => {
    it('replaces all blocks inside a transaction when descriptions are provided', async () => {
      db.post.findUniqueOrThrow.mockResolvedValue({ id: ID });
      db.post.update.mockResolvedValue({ id: ID });
      await service.update(ID, { title: 'New', descriptions: blocks });

      expect(db.$transaction).toHaveBeenCalledTimes(1);
      expect(db.postDescription.deleteMany).toHaveBeenCalledWith({ where: { postId: ID } });
      expect(
        db.postDescription.createMany.mock.calls[0][0].data.map((b: any) => b.position),
      ).toEqual([1, 2]);
      expect(db.post.update.mock.calls[0][0].data).toEqual({
        title: 'New',
        slug: undefined,
        about: undefined,
      });
    });

    it('leaves blocks untouched when descriptions are omitted', async () => {
      db.post.findUniqueOrThrow.mockResolvedValue({ id: ID });
      db.post.update.mockResolvedValue({ id: ID });
      await service.update(ID, { about: 'Changed' });
      expect(db.postDescription.deleteMany).not.toHaveBeenCalled();
      expect(db.postDescription.createMany).not.toHaveBeenCalled();
    });

    it('returns 404 for an unknown post', async () => {
      db.post.findUniqueOrThrow.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Not found', {
          code: 'P2025',
          clientVersion: '7',
        }),
      );
      await expect(service.update(ID, { title: 'x' })).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('updateStatus', () => {
    it('sets publishedAt on first activation', async () => {
      db.post.findUnique.mockResolvedValue({ publishedAt: null });
      db.post.update.mockResolvedValue({ id: ID });
      await service.updateStatus(ID, 'ACTIVE');
      const { data } = db.post.update.mock.calls[0][0];
      expect(data.status).toBe('ACTIVE');
      expect(data.publishedAt).toBeInstanceOf(Date);
    });

    it('preserves the original publishedAt on deactivation and re-activation', async () => {
      const original = new Date('2026-01-01T00:00:00Z');
      db.post.findUnique.mockResolvedValue({ publishedAt: original });
      db.post.update.mockResolvedValue({ id: ID });
      await service.updateStatus(ID, 'INACTIVE');
      await service.updateStatus(ID, 'ACTIVE');
      expect(db.post.update.mock.calls[0][0].data).toEqual({
        status: 'INACTIVE',
        publishedAt: original,
      });
      expect(db.post.update.mock.calls[1][0].data).toEqual({
        status: 'ACTIVE',
        publishedAt: original,
      });
    });

    it('returns 404 for an unknown post', async () => {
      db.post.findUnique.mockResolvedValue(null);
      await expect(service.updateStatus(ID, 'ACTIVE')).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('remove', () => {
    it('deletes the post (blocks cascade in the database)', async () => {
      db.post.delete.mockResolvedValue({ id: ID });
      await service.remove(ID);
      expect(db.post.delete).toHaveBeenCalledWith({ where: { id: ID } });
    });

    it('returns 404 when the post does not exist', async () => {
      db.post.delete.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('Not found', {
          code: 'P2025',
          clientVersion: '7',
        }),
      );
      await expect(service.remove(ID)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('slug pre-check', () => {
    const OTHER_ID = '11111111-2222-4333-8444-555555555555';

    it('create: rejects a taken slug with 409 before writing', async () => {
      db.post.findUnique.mockResolvedValue({ id: OTHER_ID });
      await expect(
        service.create({ title: 'T', slug: 'my-slug', about: 'A' }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(db.post.findUnique).toHaveBeenCalledWith({ where: { slug: 'my-slug' } });
      expect(db.post.create).not.toHaveBeenCalled();
    });

    it('update: allows changing to a slug nobody uses', async () => {
      db.post.findUniqueOrThrow.mockResolvedValue({ id: ID });
      db.post.update.mockResolvedValue({ id: ID });
      await service.update(ID, { slug: 'free-slug' });
      expect(db.post.findUnique).toHaveBeenCalledWith({ where: { slug: 'free-slug' } });
      expect(db.post.update.mock.calls[0][0].data.slug).toBe('free-slug');
    });

    it('update: allows re-sending its own slug', async () => {
      db.post.findUnique.mockResolvedValue({ id: ID });
      db.post.findUniqueOrThrow.mockResolvedValue({ id: ID });
      db.post.update.mockResolvedValue({ id: ID });
      await service.update(ID, { slug: 'my-slug' });
      expect(db.post.update).toHaveBeenCalledTimes(1);
    });

    it('update: rejects a slug owned by another record before writing', async () => {
      db.post.findUnique.mockResolvedValue({ id: OTHER_ID });
      await expect(service.update(ID, { slug: 'taken' })).rejects.toBeInstanceOf(ConflictException);
      expect(db.$transaction).not.toHaveBeenCalled();
      expect(db.post.update).not.toHaveBeenCalled();
    });

    it('update: returns 404 for an unknown id, even when the slug is taken', async () => {
      db.post.findUnique.mockImplementation(async ({ where }: any) =>
        where.id ? null : { id: OTHER_ID },
      );
      await expect(service.update(ID, { slug: 'taken' })).rejects.toBeInstanceOf(NotFoundException);
      expect(db.$transaction).not.toHaveBeenCalled();
      expect(db.post.update).not.toHaveBeenCalled();
    });

    it('update: skips the lookup when slug is not submitted', async () => {
      db.post.findUniqueOrThrow.mockResolvedValue({ id: ID });
      db.post.update.mockResolvedValue({ id: ID });
      await service.update(ID, { title: 'New' });
      expect(db.post.findUnique).not.toHaveBeenCalledWith({ where: { slug: expect.anything() } });
    });

    it('update: still maps a unique violation to 409 when the slug is taken after the check', async () => {
      db.post.findUniqueOrThrow.mockResolvedValue({ id: ID });
      db.post.update.mockRejectedValue(uniqueError());
      await expect(service.update(ID, { slug: 'raced' })).rejects.toBeInstanceOf(ConflictException);
    });
  });
});
