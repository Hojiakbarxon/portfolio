import { describe, expect, it } from 'vitest';
import { runWithConcurrency } from './run-with-concurrency.js';

describe('runWithConcurrency', () => {
  it('keeps result order, isolates failures and respects the limit', async () => {
    let running = 0;
    let maxRunning = 0;
    const results = await runWithConcurrency([1, 2, 3, 4, 5, 6], 2, async (n) => {
      running++;
      maxRunning = Math.max(maxRunning, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running--;
      if (n === 3) throw new Error('boom');
      return n * 10;
    });
    expect(maxRunning).toBe(2);
    expect(results.map((r) => (r.status === 'fulfilled' ? r.value : 'x'))).toEqual([
      10,
      20,
      'x',
      40,
      50,
      60,
    ]);
  });

  it('handles an empty list', async () => {
    await expect(runWithConcurrency([], 5, async () => 1)).resolves.toEqual([]);
  });
});
