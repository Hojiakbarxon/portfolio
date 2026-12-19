import { describe, it, expect, vi } from 'vitest';
import { ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { AdminJwtGuard } from './admin-jwt.guard.js';

function contextFor(path: string, authorization?: string, isPublic = false) {
  const request: Record<string, unknown> = {
    route: { path },
    path,
    headers: authorization ? { authorization } : {},
  };
  const reflector = { getAllAndOverride: vi.fn().mockReturnValue(isPublic) };
  const ctx = {
    getType: () => 'http',
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => request }),
  } as unknown as ExecutionContext;
  return { ctx, request, reflector: reflector as unknown as Reflector };
}

describe('AdminJwtGuard', () => {
  const jwt = new JwtService({ secret: 'x'.repeat(32) });

  it('lets public website routes through without a token', async () => {
    const { ctx, reflector } = contextFor('/api/v1/posts');
    await expect(new AdminJwtGuard(jwt, reflector).canActivate(ctx)).resolves.toBe(true);
  });

  it('lets @Public admin routes (login) through', async () => {
    const { ctx, reflector } = contextFor('/api/v1/admin/auth/login', undefined, true);
    await expect(new AdminJwtGuard(jwt, reflector).canActivate(ctx)).resolves.toBe(true);
  });

  it('rejects admin routes without a bearer token', async () => {
    const { ctx, reflector } = contextFor('/api/v1/admin/posts');
    await expect(new AdminJwtGuard(jwt, reflector).canActivate(ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects an invalid token', async () => {
    const { ctx, reflector } = contextFor('/api/v1/admin/posts', 'Bearer not-a-jwt');
    await expect(new AdminJwtGuard(jwt, reflector).canActivate(ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('rejects a token signed with another secret', async () => {
    const forged = await new JwtService({ secret: 'y'.repeat(32) }).signAsync({ sub: '1' });
    const { ctx, reflector } = contextFor('/api/v1/admin/posts', `Bearer ${forged}`);
    await expect(new AdminJwtGuard(jwt, reflector).canActivate(ctx)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('accepts a valid token and attaches the admin to the request', async () => {
    const token = await jwt.signAsync({ sub: 'admin-id', email: 'a@example.com' });
    const { ctx, request, reflector } = contextFor('/api/v1/admin/posts', `Bearer ${token}`);
    await expect(new AdminJwtGuard(jwt, reflector).canActivate(ctx)).resolves.toBe(true);
    expect(request.admin).toEqual({ sub: 'admin-id', email: 'a@example.com' });
  });
});
