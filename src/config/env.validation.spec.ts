import { describe, it, expect } from 'vitest';
import { validateEnv } from './env.validation.js';

const validEnv = {
  NODE_ENV: 'test',
  PORT: '4000',
  FRONTEND_URL: 'http://localhost:5173',
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db_test',
  JWT_SECRET: 'x'.repeat(32),
  JWT_EXPIRES_IN: '1d',
  R2_ACCOUNT_ID: 'acc',
  R2_ACCESS_KEY_ID: 'key',
  R2_SECRET_ACCESS_KEY: 'secret',
  R2_BUCKET_NAME: 'bucket',
  R2_PUBLIC_BASE_URL: '',
  MAILTRAP_TOKEN: 'token',
  MAIL_FROM_EMAIL: 'noreply@example.com',
  MAIL_FROM_NAME: 'Hojiakbar',
  SUBSCRIPTION_TOKEN_SECRET: 'y'.repeat(32),
  SUBSCRIPTION_TOKEN_EXPIRES_IN: '24h',
};

describe('validateEnv', () => {
  it('accepts a valid configuration and applies defaults', () => {
    const env = validateEnv(validEnv);
    expect(env.PORT).toBe(4000);
    expect(env.R2_PUBLIC_BASE_URL).toBeUndefined();
    expect(env.MAX_IMAGE_SIZE_BYTES).toBe(5 * 1024 * 1024);
  });

  it('reports missing variables by name without printing secret values', () => {
    const { JWT_SECRET: _secret, ...rest } = validEnv;
    const badSecret = 'short-secret-value';
    expect(() => validateEnv({ ...rest, MAILTRAP_TOKEN: '' })).toThrow(/JWT_SECRET/);
    try {
      validateEnv({ ...validEnv, JWT_SECRET: badSecret });
    } catch (error) {
      expect((error as Error).message).toContain('JWT_SECRET');
      expect((error as Error).message).not.toContain(badSecret);
    }
  });

  it('rejects invalid durations', () => {
    expect(() => validateEnv({ ...validEnv, JWT_EXPIRES_IN: '1 week' })).toThrow(/JWT_EXPIRES_IN/);
  });
});
