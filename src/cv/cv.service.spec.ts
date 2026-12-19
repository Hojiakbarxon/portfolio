import { BadGatewayException, ConflictException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '../generated/prisma/client.js';
import { asDatabaseService, createMockDatabase } from '../../test/utils/mock-database.js';
import { mockConfig } from '../../test/utils/mock-config.js';
import { PDF } from '../../test/utils/sample-files.js';
import type { R2Service } from '../storage/r2.service.js';
import { CvService } from './cv.service.js';

const pdfFile = {
  originalname: 'cv.pdf',
  mimetype: 'application/pdf',
  buffer: PDF,
  size: PDF.length,
};

describe('CvService', () => {
  let db: ReturnType<typeof createMockDatabase>;
  let r2: {
    putObject: ReturnType<typeof vi.fn>;
    deleteObject: ReturnType<typeof vi.fn>;
    publicUrl: ReturnType<typeof vi.fn>;
  };
  let service: CvService;

  beforeEach(() => {
    db = createMockDatabase();
    r2 = {
      putObject: vi.fn().mockResolvedValue(undefined),
      deleteObject: vi.fn().mockResolvedValue(undefined),
      publicUrl: vi.fn((key: string) => `https://pub.example.r2.dev/${key}`),
    };
    service = new CvService(
      asDatabaseService(db),
      r2 as unknown as R2Service,
      mockConfig({ MAX_CV_SIZE_BYTES: 1024 * 1024 }),
    );
  });

  it('uploads the PDF, deactivates the previous CV and activates the new version in a transaction', async () => {
    db.cvDocument.findFirst.mockResolvedValue({ version: 3 });
    db.cvDocument.create.mockImplementation(async ({ data }: any) => ({
      id: 'cv-4',
      createdAt: new Date(),
      ...data,
    }));

    const result = await service.upload(pdfFile);

    const key = r2.putObject.mock.calls[0][0];
    expect(key).toMatch(/^cv\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.pdf$/);
    expect(db.$transaction).toHaveBeenCalledTimes(1);
    expect(db.cvDocument.updateMany).toHaveBeenCalledWith({
      where: { status: 'ACTIVE' },
      data: { status: 'INACTIVE' },
    });
    expect(db.cvDocument.create).toHaveBeenCalledWith({
      data: { fileKey: key, version: 4, status: 'ACTIVE' },
    });
    expect(result).toMatchObject({
      id: 'cv-4',
      version: 4,
      status: 'ACTIVE',
      fileKey: key,
      url: `https://pub.example.r2.dev/${key}`,
    });
  });

  it('starts at version 1', async () => {
    db.cvDocument.findFirst.mockResolvedValue(null);
    db.cvDocument.create.mockImplementation(async ({ data }: any) => ({
      id: 'cv-1',
      createdAt: new Date(),
      ...data,
    }));
    await expect(service.upload(pdfFile)).resolves.toMatchObject({ version: 1 });
  });

  it('does not touch the database when R2 fails', async () => {
    r2.putObject.mockRejectedValue(new Error('down'));
    await expect(service.upload(pdfFile)).rejects.toBeInstanceOf(BadGatewayException);
    expect(db.$transaction).not.toHaveBeenCalled();
  });

  it('removes the uploaded object when saving metadata fails, and maps races to 409', async () => {
    db.cvDocument.findFirst.mockResolvedValue({ version: 1 });
    db.cvDocument.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: '7' }),
    );
    await expect(service.upload(pdfFile)).rejects.toBeInstanceOf(ConflictException);
    expect(r2.deleteObject).toHaveBeenCalledWith(r2.putObject.mock.calls[0][0]);
  });

  it('returns the active CV or 404', async () => {
    db.cvDocument.findFirst.mockResolvedValueOnce(null);
    await expect(service.findActive()).rejects.toBeInstanceOf(NotFoundException);

    db.cvDocument.findFirst.mockResolvedValueOnce({
      id: 'cv-2',
      version: 2,
      status: 'ACTIVE',
      fileKey: 'cv/2026/12/x.pdf',
      createdAt: new Date(),
    });
    await expect(service.findActive()).resolves.toMatchObject({
      version: 2,
      url: 'https://pub.example.r2.dev/cv/2026/12/x.pdf',
    });
    expect(db.cvDocument.findFirst.mock.calls[1][0]).toEqual({ where: { status: 'ACTIVE' } });
  });
});
