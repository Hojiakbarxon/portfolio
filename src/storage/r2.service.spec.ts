import { DeleteObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { mockConfig } from '../../test/utils/mock-config.js';
import { R2Service, StorageError } from './r2.service.js';

const config = (publicBase: string | undefined = 'https://pub.example.r2.dev/') =>
  mockConfig({
    R2_ACCOUNT_ID: 'account123',
    R2_ACCESS_KEY_ID: 'key-id',
    R2_SECRET_ACCESS_KEY: 'super-secret-key',
    R2_BUCKET_NAME: 'school',
    R2_PUBLIC_BASE_URL: publicBase,
  });

describe('R2Service', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('uploads with PutObjectCommand to the configured bucket', async () => {
    const send = vi.spyOn(S3Client.prototype, 'send').mockResolvedValue({} as never);
    const body = Buffer.from('data');
    await new R2Service(config()).putObject('images/a.png', body, 'image/png');

    const command = send.mock.calls[0][0] as PutObjectCommand;
    expect(command).toBeInstanceOf(PutObjectCommand);
    expect(command.input).toMatchObject({
      Bucket: 'school',
      Key: 'images/a.png',
      Body: body,
      ContentType: 'image/png',
      ContentLength: 4,
    });
  });

  it('targets the account R2 endpoint', async () => {
    const service = new R2Service(config());
    const endpoint = await (service as any).client.config.endpoint();
    expect(endpoint.hostname).toBe('account123.r2.cloudflarestorage.com');
  });

  it('wraps upload failures in StorageError without leaking credentials', async () => {
    vi.spyOn(S3Client.prototype, 'send').mockRejectedValue(
      Object.assign(new Error('Access Denied'), { name: 'AccessDenied' }),
    );
    const error = await new R2Service(config())
      .putObject('images/a.png', Buffer.from('x'), 'image/png')
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(StorageError);
    expect((error as Error).message).toBe('File upload to storage failed');
    expect((error as Error).message).not.toContain('super-secret-key');
  });

  it('deletes objects and wraps delete failures', async () => {
    const send = vi.spyOn(S3Client.prototype, 'send').mockResolvedValueOnce({} as never);
    const service = new R2Service(config());
    await service.deleteObject('cv/a.pdf');
    expect(send.mock.calls[0][0]).toBeInstanceOf(DeleteObjectCommand);

    send.mockRejectedValueOnce(new Error('network'));
    await expect(service.deleteObject('cv/a.pdf')).rejects.toBeInstanceOf(StorageError);
  });

  it('builds public URLs only when a public base URL is configured', () => {
    expect(new R2Service(config()).publicUrl('images/a.png')).toBe(
      'https://pub.example.r2.dev/images/a.png',
    );
    expect(new R2Service(config('')).publicUrl('images/a.png')).toBeNull();
    expect(
      new R2Service(mockConfig({ R2_ACCOUNT_ID: 'a', R2_BUCKET_NAME: 'b' })).publicUrl('x'),
    ).toBeNull();
  });
});
