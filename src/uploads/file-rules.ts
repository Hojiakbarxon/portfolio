import { randomUUID } from 'node:crypto';
import { extname } from 'node:path';
import { BadRequestException, PayloadTooLargeException } from '@nestjs/common';

/** The parts of a Multer in-memory file that the upload code uses. */
export interface IncomingFile {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

interface AllowedType {
  mimeTypes: string[];
  extensions: string[];
  /** Canonical extension used in the generated object key. */
  keyExtension: string;
  /** Checks the file's leading bytes ("magic number"). */
  matches: (bytes: Buffer) => boolean;
}

export interface UploadRule {
  /** R2 key prefix ("folder"). */
  folder: 'images' | 'audios' | 'cv';
  label: string;
  types: AllowedType[];
}

const ascii = (bytes: Buffer, start: number, end: number) =>
  bytes.subarray(start, end).toString('latin1');
const startsWith = (bytes: Buffer, signature: number[]) =>
  signature.every((byte, i) => bytes[i] === byte);
const isFtyp = (bytes: Buffer, brands: string[]) =>
  ascii(bytes, 4, 8) === 'ftyp' && brands.includes(ascii(bytes, 8, 12));

export const IMAGE_RULE: UploadRule = {
  folder: 'images',
  label: 'image',
  types: [
    {
      mimeTypes: ['image/jpeg'],
      extensions: ['.jpg', '.jpeg'],
      keyExtension: '.jpg',
      matches: (b) => startsWith(b, [0xff, 0xd8, 0xff]),
    },
    {
      mimeTypes: ['image/png'],
      extensions: ['.png'],
      keyExtension: '.png',
      matches: (b) => startsWith(b, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    },
    {
      mimeTypes: ['image/gif'],
      extensions: ['.gif'],
      keyExtension: '.gif',
      matches: (b) => ['GIF87a', 'GIF89a'].includes(ascii(b, 0, 6)),
    },
    {
      mimeTypes: ['image/webp'],
      extensions: ['.webp'],
      keyExtension: '.webp',
      matches: (b) => ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WEBP',
    },
    {
      mimeTypes: ['image/avif'],
      extensions: ['.avif'],
      keyExtension: '.avif',
      matches: (b) => isFtyp(b, ['avif', 'avis']),
    },
  ],
};

export const AUDIO_RULE: UploadRule = {
  folder: 'audios',
  label: 'audio file',
  types: [
    {
      mimeTypes: ['audio/mpeg', 'audio/mp3'],
      extensions: ['.mp3'],
      keyExtension: '.mp3',
      // ID3 tag or an MPEG frame sync
      matches: (b) => ascii(b, 0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0),
    },
    {
      mimeTypes: ['audio/wav', 'audio/x-wav', 'audio/wave'],
      extensions: ['.wav'],
      keyExtension: '.wav',
      matches: (b) => ascii(b, 0, 4) === 'RIFF' && ascii(b, 8, 12) === 'WAVE',
    },
    {
      mimeTypes: ['audio/ogg'],
      extensions: ['.ogg', '.oga'],
      keyExtension: '.ogg',
      matches: (b) => ascii(b, 0, 4) === 'OggS',
    },
    {
      mimeTypes: ['audio/mp4', 'audio/x-m4a', 'audio/m4a'],
      extensions: ['.m4a'],
      keyExtension: '.m4a',
      matches: (b) => ascii(b, 4, 8) === 'ftyp',
    },
  ],
};

export const CV_RULE: UploadRule = {
  folder: 'cv',
  label: 'PDF',
  types: [
    {
      mimeTypes: ['application/pdf'],
      extensions: ['.pdf'],
      keyExtension: '.pdf',
      matches: (b) => ascii(b, 0, 5) === '%PDF-',
    },
  ],
};

export interface ValidatedFile {
  key: string;
  contentType: string;
}

/**
 * Validates presence, size, MIME type, extension and file signature, and
 * generates a safe, unique object key such as `images/2026/12/<uuid>.png`.
 * The original filename is never used in the key.
 */
export function validateUpload(
  file: IncomingFile | undefined,
  rule: UploadRule,
  maxBytes: number,
  now: Date = new Date(),
): ValidatedFile {
  if (!file) throw new BadRequestException('A file must be sent in the "file" form field');
  if (file.size === 0 || file.buffer.length === 0)
    throw new BadRequestException('The uploaded file is empty');
  if (file.size > maxBytes) {
    throw new PayloadTooLargeException(
      `The ${rule.label} must not be larger than ${maxBytes} bytes`,
    );
  }

  const mimeType = file.mimetype.toLowerCase();
  const extension = extname(file.originalname).toLowerCase();
  const type = rule.types.find((t) => t.mimeTypes.includes(mimeType));
  const allowed = rule.types.flatMap((t) => t.extensions).join(', ');

  if (!type || !type.extensions.includes(extension)) {
    throw new BadRequestException(`Invalid ${rule.label}: allowed file types are ${allowed}`);
  }
  if (!type.matches(file.buffer)) {
    throw new BadRequestException(`Invalid ${rule.label}: file content does not match its type`);
  }

  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return {
    key: `${rule.folder}/${year}/${month}/${randomUUID()}${type.keyExtension}`,
    contentType: type.mimeTypes[0],
  };
}
