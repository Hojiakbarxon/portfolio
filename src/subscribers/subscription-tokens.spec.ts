import { describe, expect, it } from 'vitest';
import {
  CONFIRMATION_TOKEN_PATTERN,
  createUnsubscribeToken,
  generateConfirmationToken,
  hashToken,
  verifyUnsubscribeToken,
} from './subscription-tokens.js';

const SECRET = 'k'.repeat(64);
const ID = '5d0f3c1e-2a4b-4c6d-8e9f-0a1b2c3d4e5f';

describe('subscription tokens', () => {
  it('generates unique, unguessable confirmation tokens and stores only a hash', () => {
    const a = generateConfirmationToken();
    const b = generateConfirmationToken();
    expect(a.token).toMatch(CONFIRMATION_TOKEN_PATTERN);
    expect(a.token).not.toBe(b.token);
    expect(a.hash).toBe(hashToken(a.token));
    expect(a.hash).not.toContain(a.token);
  });

  it('creates unsubscribe tokens that verify back to the subscriber id', () => {
    const token = createUnsubscribeToken(ID, SECRET);
    expect(verifyUnsubscribeToken(token, SECRET)).toBe(ID);
  });

  it('rejects tampered, forged or malformed unsubscribe tokens', () => {
    const token = createUnsubscribeToken(ID, SECRET);
    const otherId = '00000000-0000-4000-8000-000000000000';
    expect(verifyUnsubscribeToken(token.replace(ID, otherId), SECRET)).toBeNull();
    expect(verifyUnsubscribeToken(createUnsubscribeToken(ID, 'x'.repeat(64)), SECRET)).toBeNull();
    expect(verifyUnsubscribeToken('no-separator', SECRET)).toBeNull();
    expect(verifyUnsubscribeToken(`${ID}.short`, SECRET)).toBeNull();
  });
});
