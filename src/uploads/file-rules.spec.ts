import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { JPEG, MP3, PDF, PNG, SVG, TEXT, WEBP } from '../../test/utils/sample-files.js';
import { AUDIO_RULE, CV_RULE, IMAGE_RULE, IncomingFile, validateUpload } from './file-rules.js';

const file = (originalname: string, mimetype: string, buffer: Buffer): IncomingFile => ({
  originalname,
  mimetype,
  buffer,
  size: buffer.length,
});
const NOW = new Date('2026-12-19T10:00:00Z');
const MB = 1024 * 1024;

describe('validateUpload', () => {
  it.each([
    ['photo.png', 'image/png', PNG, '.png'],
    ['photo.JPEG', 'image/jpeg', JPEG, '.jpg'],
    ['photo.webp', 'image/webp', WEBP, '.webp'],
  ])('accepts %s and generates a safe unique key', (name, mime, buffer, ext) => {
    const a = validateUpload(file(name, mime, buffer), IMAGE_RULE, MB, NOW);
    const b = validateUpload(file(name, mime, buffer), IMAGE_RULE, MB, NOW);
    expect(a.key).toMatch(new RegExp(`^images/2026/12/[0-9a-f-]{36}\\${ext}$`));
    expect(a.key).not.toBe(b.key);
    expect(a.key).not.toContain('photo');
    expect(a.contentType).toBe(mime);
  });

  it('never uses the original filename (path traversal attempts are ignored)', () => {
    const { key } = validateUpload(
      file('../../etc/passwd.png', 'image/png', PNG),
      IMAGE_RULE,
      MB,
      NOW,
    );
    expect(key).toMatch(/^images\/2026\/12\/[0-9a-f-]{36}\.png$/);
  });

  it('puts audio in audios/ and CVs in cv/', () => {
    expect(validateUpload(file('talk.mp3', 'audio/mpeg', MP3), AUDIO_RULE, MB, NOW).key).toMatch(
      /^audios\/2026\/12\/.+\.mp3$/,
    );
    expect(validateUpload(file('cv.pdf', 'application/pdf', PDF), CV_RULE, MB, NOW).key).toMatch(
      /^cv\/2026\/12\/.+\.pdf$/,
    );
  });

  it('requires a non-empty file', () => {
    expect(() => validateUpload(undefined, IMAGE_RULE, MB)).toThrow(BadRequestException);
    expect(() =>
      validateUpload(file('a.png', 'image/png', Buffer.alloc(0)), IMAGE_RULE, MB),
    ).toThrow('The uploaded file is empty');
  });

  it('rejects files larger than the limit with 413', () => {
    expect(() => validateUpload(file('a.png', 'image/png', PNG), IMAGE_RULE, 10)).toThrow(
      PayloadTooLargeException,
    );
  });

  it.each([
    ['disallowed MIME type (SVG)', file('logo.svg', 'image/svg+xml', SVG)],
    ['extension not matching MIME type', file('photo.gif', 'image/png', PNG)],
    ['no extension', file('photo', 'image/png', PNG)],
    ['spoofed content', file('photo.png', 'image/png', TEXT)],
    ['PDF uploaded as image', file('cv.png', 'image/png', PDF)],
  ])('rejects %s', (_name, input) => {
    expect(() => validateUpload(input, IMAGE_RULE, MB)).toThrow(BadRequestException);
  });

  it('accepts only real PDFs for the CV', () => {
    expect(() => validateUpload(file('cv.pdf', 'application/pdf', PNG), CV_RULE, MB)).toThrow(
      'file content does not match its type',
    );
    expect(() => validateUpload(file('cv.docx', 'application/msword', PDF), CV_RULE, MB)).toThrow(
      'allowed file types are .pdf',
    );
  });
});
