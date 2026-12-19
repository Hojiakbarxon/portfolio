import { describe, expect, it } from 'vitest';
import { resolvePublishedAt } from './published-at.js';

describe('resolvePublishedAt', () => {
  const now = new Date('2026-12-19T10:00:00Z');
  const original = new Date('2026-01-01T00:00:00Z');

  it('sets publishedAt the first time content becomes ACTIVE', () => {
    expect(resolvePublishedAt('ACTIVE', null, now)).toBe(now);
  });

  it('keeps the original publishedAt when re-activated', () => {
    expect(resolvePublishedAt('ACTIVE', original, now)).toBe(original);
  });

  it('keeps publishedAt when deactivated, and stays null for never-published content', () => {
    expect(resolvePublishedAt('INACTIVE', original, now)).toBe(original);
    expect(resolvePublishedAt('INACTIVE', null, now)).toBeNull();
  });
});
