import { describe, expect, it } from 'vitest';
import { extractYouTubeVideoId } from './youtube.js';

describe('extractYouTubeVideoId', () => {
  it.each([
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtube.com/watch?v=dQw4w9WgXcQ&t=42',
    'https://m.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ',
    'https://www.youtube.com/embed/dQw4w9WgXcQ',
    'https://www.youtube.com/shorts/dQw4w9WgXcQ',
  ])('accepts %s', (url) => {
    expect(extractYouTubeVideoId(url)).toBe('dQw4w9WgXcQ');
  });

  it.each([
    'http://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://www.youtube.com.evil.com/watch?v=dQw4w9WgXcQ',
    'https://vimeo.com/123456',
    'https://www.youtube.com/watch?v=short',
    'https://www.youtube.com/channel/abc',
    'not a url',
  ])('rejects %s', (url) => {
    expect(extractYouTubeVideoId(url)).toBeNull();
  });
});
