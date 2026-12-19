import { describe, it, expect } from 'vitest';
import { BCRYPT_COST, hashPassword, verifyPassword } from './password.js';

describe('password hashing', () => {
  it('produces a bcrypt hash with cost factor 10, never the plaintext', async () => {
    const hash = await hashPassword('s3cret-password');
    expect(BCRYPT_COST).toBe(10);
    expect(hash).toMatch(/^\$2[aby]\$10\$/);
    expect(hash).not.toContain('s3cret-password');
  });

  it('verifies the correct password and rejects a wrong one', async () => {
    const hash = await hashPassword('correct horse');
    await expect(verifyPassword('correct horse', hash)).resolves.toBe(true);
    await expect(verifyPassword('wrong horse', hash)).resolves.toBe(false);
  });
});
