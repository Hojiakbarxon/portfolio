import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { CreatePostDto } from '../../posts/dto/create-post.dto.js';

// Same options as the global pipe configured in app.setup.ts.
const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });

async function validatePost(descriptions: unknown[]): Promise<string[]> {
  try {
    await pipe.transform(
      { title: 'T', slug: 'a-post', about: 'About', descriptions },
      { type: 'body', metatype: CreatePostDto },
    );
    return [];
  } catch (error) {
    expect(error).toBeInstanceOf(BadRequestException);
    return ((error as BadRequestException).getResponse() as { message: string[] }).message;
  }
}

const validBlocks = [
  { type: 'TEXT', data: { content: '<p>Hello</p>' } },
  { type: 'IMAGE', data: { url: 'https://cdn.example.com/a.png', alt: 'Alt', caption: null } },
  {
    type: 'IMAGE_GALLERY',
    data: {
      layout: 'HORIZONTAL',
      images: [
        { url: 'https://cdn.example.com/1.png', alt: 'One', caption: 'First' },
        { url: 'https://cdn.example.com/2.png', alt: 'Two' },
      ],
    },
  },
  {
    type: 'VIDEO',
    data: { provider: 'YOUTUBE', url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ' },
  },
  {
    type: 'AUDIO',
    data: { url: 'https://cdn.example.com/a.mp3', title: 'T', mimeType: 'audio/mpeg' },
  },
  {
    type: 'CODE',
    data: { language: 'typescript', code: 'const a = 1;\n  return a;', caption: 'x' },
  },
];

describe('ContentBlockDto validation', () => {
  it('accepts every supported block type', async () => {
    await expect(validatePost(validBlocks)).resolves.toEqual([]);
  });

  it('preserves code whitespace exactly', async () => {
    const dto = (await pipe.transform(
      { title: 'T', slug: 'a', about: 'A', descriptions: [validBlocks[5]] },
      { type: 'body', metatype: CreatePostDto },
    )) as CreatePostDto;
    expect((dto.descriptions![0].data as { code: string }).code).toBe('const a = 1;\n  return a;');
  });

  it.each([
    [
      'unknown type',
      { type: 'HTML', data: {} },
      'descriptions.0.type must be one of the following values',
    ],
    ['missing data', { type: 'TEXT' }, 'descriptions.0.data must be an object'],
    [
      'TEXT without content',
      { type: 'TEXT', data: {} },
      'descriptions.0.data.content should not be empty',
    ],
    [
      'IMAGE without alt',
      { type: 'IMAGE', data: { url: 'https://x.io/a.png' } },
      'descriptions.0.data.alt should not be empty',
    ],
    [
      'IMAGE with invalid url',
      { type: 'IMAGE', data: { url: 'javascript:alert(1)', alt: 'a' } },
      'descriptions.0.data.url must be a URL address',
    ],
    [
      'data from another type',
      { type: 'IMAGE', data: { content: '<p>x</p>' } },
      'descriptions.0.data.property content should not exist',
    ],
    [
      'empty gallery',
      { type: 'IMAGE_GALLERY', data: { layout: 'HORIZONTAL', images: [] } },
      'descriptions.0.data.images must contain at least 1 elements',
    ],
    [
      'unsupported gallery layout',
      {
        type: 'IMAGE_GALLERY',
        data: { layout: 'GRID', images: [{ url: 'https://x.io/a.png', alt: 'a' }] },
      },
      'descriptions.0.data.layout must be one of the following values: HORIZONTAL',
    ],
    [
      'gallery image without alt',
      {
        type: 'IMAGE_GALLERY',
        data: { layout: 'HORIZONTAL', images: [{ url: 'https://x.io/a.png' }] },
      },
      'descriptions.0.data.images.0.alt should not be empty',
    ],
    [
      'non-YouTube video',
      { type: 'VIDEO', data: { provider: 'YOUTUBE', url: 'https://vimeo.com/123' } },
      'descriptions.0.data.url must be a valid https YouTube video URL',
    ],
    [
      'unsupported video provider',
      { type: 'VIDEO', data: { provider: 'VIMEO', url: 'https://youtu.be/dQw4w9WgXcQ' } },
      'descriptions.0.data.provider must be one of the following values: YOUTUBE',
    ],
    [
      'embed HTML instead of URL',
      {
        type: 'VIDEO',
        data: { provider: 'YOUTUBE', url: '<iframe src="https://youtube.com"></iframe>' },
      },
      'descriptions.0.data.url must be a valid https YouTube video URL',
    ],
    [
      'AUDIO with non-audio mime type',
      { type: 'AUDIO', data: { url: 'https://x.io/a.mp3', mimeType: 'text/html' } },
      'mimeType must be an audio MIME type',
    ],
    [
      'CODE without language',
      { type: 'CODE', data: { code: 'x' } },
      'descriptions.0.data.language should not be empty',
    ],
    [
      'client-supplied position',
      { type: 'TEXT', data: { content: 'x' }, position: 5 },
      'descriptions.0.property position should not exist',
    ],
  ])('rejects %s', async (_name, block, expectedMessage) => {
    const messages = await validatePost([block]);
    expect(messages.some((m) => m.includes(expectedMessage))).toBe(true);
  });
});
