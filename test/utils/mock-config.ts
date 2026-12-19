import type { ConfigService } from '@nestjs/config';

export const TEST_CONFIG: Record<string, unknown> = {
  FRONTEND_URL: 'http://localhost:5173',
  MAILTRAP_TOKEN: 'test-mailtrap-token',
  MAIL_FROM_EMAIL: 'noreply@example.com',
  MAIL_FROM_NAME: 'Hojiakbar',
  SUBSCRIPTION_TOKEN_SECRET: 's'.repeat(64),
  SUBSCRIPTION_TOKEN_EXPIRES_IN: '24h',
  JWT_EXPIRES_IN: '1d',
};

/** ConfigService stand-in for unit tests. */
export function mockConfig(overrides: Record<string, unknown> = {}): ConfigService<any, true> {
  const values = { ...TEST_CONFIG, ...overrides };
  return { get: (key: string) => values[key] } as unknown as ConfigService<any, true>;
}
