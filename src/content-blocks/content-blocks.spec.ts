import { BadRequestException } from '@nestjs/common';
import { describe, expect, it } from 'vitest';
import { toBlockRecords } from './content-blocks.js';
import type { ContentBlockDto } from './dto/content-block.dto.js';

const block = (type: string, data: object) => ({ type, data }) as ContentBlockDto;

describe('toBlockRecords', () => {
  it('assigns positions from array order starting at 1', () => {
    const records = toBlockRecords([
      block('CODE', { language: 'ts', code: 'a' }),
      block('TEXT', { content: '<p>b</p>' }),
      block('IMAGE', { url: 'https://x.io/c.png', alt: 'c' }),
    ]);
    expect(records.map((r) => [r.type, r.position])).toEqual([
      ['CODE', 1],
      ['TEXT', 2],
      ['IMAGE', 3],
    ]);
  });

  it('sanitizes TEXT HTML: removes scripts, handlers and javascript: links', () => {
    const [record] = toBlockRecords([
      block('TEXT', {
        content:
          '<h2 onclick="x()">Hi</h2><script>alert(1)</script><p style="color:red">ok <a href="javascript:alert(1)">bad</a> <a href="https://x.io" target="_blank">good</a></p><img src=x onerror=alert(1)>',
      }),
    ]);
    expect((record.data as { content: string }).content).toBe(
      '<h2>Hi</h2><p>ok <a>bad</a> <a href="https://x.io" target="_blank" rel="noopener noreferrer">good</a></p>',
    );
  });

  it('keeps allowed formatting markup', () => {
    const html =
      '<p><strong>a</strong> <em>b</em></p><ul><li>c</li></ul><pre><code class="language-ts">x</code></pre>';
    const [record] = toBlockRecords([block('TEXT', { content: html })]);
    expect((record.data as { content: string }).content).toBe(html);
  });

  it('rejects TEXT that is empty after sanitization', () => {
    expect(() => toBlockRecords([block('TEXT', { content: '<script>alert(1)</script>' })])).toThrow(
      BadRequestException,
    );
  });

  it('does not alter CODE content', () => {
    const code = '<script>\n\tconst a = 1;\n</script>  ';
    const [record] = toBlockRecords([block('CODE', { language: 'html', code })]);
    expect((record.data as { code: string }).code).toBe(code);
  });
});
