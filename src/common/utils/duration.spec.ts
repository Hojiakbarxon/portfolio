import { describe, it, expect } from 'vitest';
import { parseDurationToSeconds } from './duration.js';

describe('parseDurationToSeconds', () => {
  it.each([
    ['30s', 30],
    ['15m', 900],
    ['24h', 86400],
    ['1d', 86400],
    ['120', 120],
  ])('parses %s', (input, expected) => {
    expect(parseDurationToSeconds(input)).toBe(expected);
  });

  it.each(['', 'abc', '1w', '-5m', '0h'])('rejects %s', (input) => {
    expect(parseDurationToSeconds(input)).toBeNull();
  });
});
