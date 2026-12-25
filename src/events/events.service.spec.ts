import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it } from 'vitest';
import { Prisma } from '../generated/prisma/client.js';
import { asDatabaseService, createMockDatabase } from '../../test/utils/mock-database.js';
import type { ContentBlockDto } from '../content-blocks/dto/content-block.dto.js';
import { assertValidDateRange, EventsService } from './events.service.js';

const ID = '3c9d7e7a-1b2c-4d5e-8f90-a1b2c3d4e5f6';
const start = new Date('2026-05-01T09:00:00Z');
const end = new Date('2026-05-02T18:00:00Z');

function uniqueError() {
  return new Prisma.PrismaClientKnownRequestError('Unique', { code: 'P2002', clientVersion: '7' });
}

describe('assertValidDateRange', () => {
  it('accepts a missing or later end date and equal dates', () => {
    expect(() => assertValidDateRange(start, null)).not.toThrow();
    expect(() => assertValidDateRange(start, end)).not.toThrow();
    expect(() => assertValidDateRange(start, start)).not.toThrow();
  });

  it('rejects an end date earlier than the start date', () => {
    expect(() => assertValidDateRange(end, start)).toThrow(BadRequestException);
  });
});

describe('EventsService', () => {
  let db: ReturnType<typeof createMockDatabase>;
  let service: EventsService;

  beforeEach(() => {
    db = createMockDatabase();
    service = new EventsService(asDatabaseService(db));
    // By default the record exists (lookup by id) and every slug is free.
    db.event.findUnique.mockImplementation(async ({ where }: any) =>
      where.id ? { id: ID } : null,
    );
  });

  it('lists only ACTIVE events ordered by start date', async () => {
    db.event.findMany.mockResolvedValue([]);
    db.event.count.mockResolvedValue(0);
    await service.findPublished({ page: 1, limit: 10 });
    const args = db.event.findMany.mock.calls[0][0];
    expect(args.where).toEqual({ status: 'ACTIVE' });
    expect(args.orderBy).toEqual([{ startDate: 'desc' }, { id: 'desc' }]);
  });

  it('returns 404 for an inactive or unknown slug', async () => {
    db.event.findFirst.mockResolvedValue(null);
    await expect(service.findPublishedBySlug('hidden')).rejects.toBeInstanceOf(NotFoundException);
    expect(db.event.findFirst.mock.calls[0][0].where).toEqual({ slug: 'hidden', status: 'ACTIVE' });
  });

  it('creates an event with ordered blocks and default INACTIVE status', async () => {
    db.event.create.mockResolvedValue({ id: ID });
    await service.create({
      title: 'DevFest',
      slug: 'devfest',
      about: 'A',
      startDate: start,
      endDate: end,
      descriptions: [
        { type: 'IMAGE', data: { url: 'https://x.io/a.png', alt: 'a' } },
        { type: 'TEXT', data: { content: '<p>b</p>' } },
      ] as ContentBlockDto[],
    });
    const { data } = db.event.create.mock.calls[0][0];
    expect(data.status).toBeUndefined();
    expect(data.descriptions.create.map((b: any) => b.position)).toEqual([1, 2]);
  });

  it('rejects creation when endDate is before startDate without touching the database', async () => {
    await expect(
      service.create({ title: 'T', slug: 't', about: 'A', startDate: end, endDate: start }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.event.create).not.toHaveBeenCalled();
  });

  it('validates the date range on update against the stored dates', async () => {
    db.event.findUniqueOrThrow.mockResolvedValue({ startDate: start, endDate: end });
    await expect(
      service.update(ID, { endDate: new Date('2026-04-01T00:00:00Z') }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(db.event.update).not.toHaveBeenCalled();
  });

  it('allows clearing endDate and coverImage with null', async () => {
    db.event.findUniqueOrThrow.mockResolvedValue({ startDate: start, endDate: end });
    db.event.update.mockResolvedValue({ id: ID });
    await service.update(ID, { endDate: null, coverImage: null });
    expect(db.event.update.mock.calls[0][0].data).toMatchObject({
      endDate: null,
      coverImage: null,
    });
  });

  it('replaces blocks in a transaction when descriptions are provided', async () => {
    db.event.findUniqueOrThrow.mockResolvedValue({ startDate: start, endDate: null });
    db.event.update.mockResolvedValue({ id: ID });
    await service.update(ID, {
      descriptions: [{ type: 'CODE', data: { language: 'js', code: 'x' } }] as ContentBlockDto[],
    });
    expect(db.eventDescription.deleteMany).toHaveBeenCalledWith({ where: { eventId: ID } });
    expect(db.eventDescription.createMany.mock.calls[0][0].data).toEqual([
      { type: 'CODE', data: { language: 'js', code: 'x' }, position: 1, eventId: ID },
    ]);
  });

  it('activates and deactivates while preserving the first publishedAt', async () => {
    const original = new Date('2026-01-01T00:00:00Z');
    db.event.findUnique.mockResolvedValueOnce({ publishedAt: null });
    db.event.findUnique.mockResolvedValueOnce({ publishedAt: original });
    db.event.update.mockResolvedValue({ id: ID });

    await service.updateStatus(ID, 'ACTIVE');
    await service.updateStatus(ID, 'INACTIVE');
    expect(db.event.update.mock.calls[0][0].data.publishedAt).toBeInstanceOf(Date);
    expect(db.event.update.mock.calls[1][0].data).toEqual({
      status: 'INACTIVE',
      publishedAt: original,
    });
  });

  it('deletes an event', async () => {
    db.event.delete.mockResolvedValue({ id: ID });
    await service.remove(ID);
    expect(db.event.delete).toHaveBeenCalledWith({ where: { id: ID } });
  });

  describe('slug pre-check', () => {
    const OTHER_ID = '11111111-2222-4333-8444-555555555555';

    it('create: rejects a taken slug with 409 before writing', async () => {
      db.event.findUnique.mockResolvedValue({ id: OTHER_ID });
      await expect(
        service.create({ title: 'T', slug: 'my-slug', about: 'A', startDate: start }),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(db.event.findUnique).toHaveBeenCalledWith({ where: { slug: 'my-slug' } });
      expect(db.event.create).not.toHaveBeenCalled();
    });

    it('update: allows changing to a slug nobody uses', async () => {
      db.event.findUniqueOrThrow.mockResolvedValue({ startDate: start, endDate: end });
      db.event.update.mockResolvedValue({ id: ID });
      await service.update(ID, { slug: 'free-slug' });
      expect(db.event.findUnique).toHaveBeenCalledWith({ where: { slug: 'free-slug' } });
      expect(db.event.update.mock.calls[0][0].data.slug).toBe('free-slug');
    });

    it('update: allows re-sending its own slug', async () => {
      db.event.findUnique.mockResolvedValue({ id: ID });
      db.event.findUniqueOrThrow.mockResolvedValue({ startDate: start, endDate: end });
      db.event.update.mockResolvedValue({ id: ID });
      await service.update(ID, { slug: 'my-slug' });
      expect(db.event.update).toHaveBeenCalledTimes(1);
    });

    it('update: rejects a slug owned by another record before writing', async () => {
      db.event.findUnique.mockResolvedValue({ id: OTHER_ID });
      await expect(service.update(ID, { slug: 'taken' })).rejects.toBeInstanceOf(ConflictException);
      expect(db.$transaction).not.toHaveBeenCalled();
      expect(db.event.update).not.toHaveBeenCalled();
    });

    it('update: returns 404 for an unknown id, even when the slug is taken', async () => {
      db.event.findUnique.mockImplementation(async ({ where }: any) =>
        where.id ? null : { id: OTHER_ID },
      );
      await expect(service.update(ID, { slug: 'taken' })).rejects.toBeInstanceOf(NotFoundException);
      expect(db.$transaction).not.toHaveBeenCalled();
      expect(db.event.update).not.toHaveBeenCalled();
    });

    it('update: skips the lookup when slug is not submitted', async () => {
      db.event.findUniqueOrThrow.mockResolvedValue({ startDate: start, endDate: end });
      db.event.update.mockResolvedValue({ id: ID });
      await service.update(ID, { title: 'New' });
      expect(db.event.findUnique).not.toHaveBeenCalledWith({ where: { slug: expect.anything() } });
    });

    it('update: still maps a unique violation to 409 when the slug is taken after the check', async () => {
      db.event.findUniqueOrThrow.mockResolvedValue({ startDate: start, endDate: end });
      db.event.update.mockRejectedValue(uniqueError());
      await expect(service.update(ID, { slug: 'raced' })).rejects.toBeInstanceOf(ConflictException);
    });
  });
});
