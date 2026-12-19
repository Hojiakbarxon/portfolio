import { describe, it, expect, vi, beforeEach } from 'vitest';
import { UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { ConfigService } from '@nestjs/config';
import type { AdminsService } from '../admins/admins.service.js';
import { hashPassword } from '../admins/password.js';
import { AuthService } from './auth.service.js';

describe('AuthService', () => {
  const jwt = new JwtService({ secret: 'x'.repeat(32) });
  const config = { get: vi.fn().mockReturnValue('1d') } as unknown as ConfigService<any, true>;
  let admins: { findByEmailWithPassword: ReturnType<typeof vi.fn> };
  let service: AuthService;

  beforeEach(async () => {
    const admin = {
      id: '0b9f2a5e-8d3c-4f6a-9b1e-2c3d4e5f6a7b',
      email: 'admin@example.com',
      password: await hashPassword('correct-password'),
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    admins = {
      findByEmailWithPassword: vi.fn(async (email: string) =>
        email === admin.email ? admin : null,
      ),
    };
    service = new AuthService(admins as unknown as AdminsService, jwt, config);
  });

  it('returns a signed JWT for valid credentials', async () => {
    const result = await service.login('admin@example.com', 'correct-password');
    expect(result.tokenType).toBe('Bearer');
    expect(result.expiresIn).toBe(86400);
    const payload = await jwt.verifyAsync(result.accessToken);
    expect(payload).toMatchObject({
      sub: '0b9f2a5e-8d3c-4f6a-9b1e-2c3d4e5f6a7b',
      email: 'admin@example.com',
    });
    expect(JSON.stringify(result)).not.toContain('$2b$');
  });

  it('rejects a wrong password', async () => {
    await expect(service.login('admin@example.com', 'wrong')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects an unknown email with the same error', async () => {
    await expect(service.login('nobody@example.com', 'correct-password')).rejects.toThrow(
      'Invalid email or password',
    );
  });
});
