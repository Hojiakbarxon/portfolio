import { BadGatewayException, BadRequestException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mockConfig } from '../../test/utils/mock-config.js';
import { MP3, PNG, TEXT } from '../../test/utils/sample-files.js';
import type { R2Service } from '../storage/r2.service.js';
import { StorageError } from '../storage/r2.service.js';
import { UploadsService } from './uploads.service.js';

describe('UploadsService', () => {
  let r2: { putObject: ReturnType<typeof vi.fn>; publicUrl: ReturnType<typeof vi.fn> };
  let service: UploadsService;

  beforeEach(() => {
    r2 = {
      putObject: vi.fn().mockResolvedValue(undefined),
      publicUrl: vi.fn((key: string) => `https://pub.example.r2.dev/${key}`),
    };
    service = new UploadsService(
      r2 as unknown as R2Service,
      mockConfig({ MAX_IMAGE_SIZE_BYTES: 1024, MAX_AUDIO_SIZE_BYTES: 1024 }),
    );
  });

  it('uploads a valid image to images/ and returns key and public URL', async () => {
    const result = await service.uploadImage({
      originalname: 'a.png',
      mimetype: 'image/png',
      buffer: PNG,
      size: PNG.length,
    });
    expect(result.key).toMatch(/^images\//);
    expect(result).toMatchObject({
      url: `https://pub.example.r2.dev/${result.key}`,
      contentType: 'image/png',
      size: PNG.length,
    });
    expect(r2.putObject).toHaveBeenCalledWith(result.key, PNG, 'image/png');
  });

  it('uploads audio to audios/', async () => {
    const result = await service.uploadAudio({
      originalname: 'a.mp3',
      mimetype: 'audio/mpeg',
      buffer: MP3,
      size: MP3.length,
    });
    expect(result.key).toMatch(/^audios\/.+\.mp3$/);
  });

  it('does not call R2 for invalid files', async () => {
    await expect(
      service.uploadImage({
        originalname: 'a.png',
        mimetype: 'image/png',
        buffer: TEXT,
        size: TEXT.length,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(r2.putObject).not.toHaveBeenCalled();
  });

  it('returns 502 when R2 fails', async () => {
    r2.putObject.mockRejectedValue(new StorageError('File upload to storage failed'));
    await expect(
      service.uploadImage({
        originalname: 'a.png',
        mimetype: 'image/png',
        buffer: PNG,
        size: PNG.length,
      }),
    ).rejects.toBeInstanceOf(BadGatewayException);
  });
});
