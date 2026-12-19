import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import type { JwtPayload } from '../../auth/jwt-payload.js';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator.js';

/**
 * Global guard. Every route whose path starts with `/api/v1/admin` requires a
 * valid `Authorization: Bearer <token>` header unless it is marked @Public().
 * Non-admin (public website) routes are not affected.
 *
 * The matched route pattern (e.g. `/api/v1/admin/posts/:id`) is used rather
 * than the raw URL, so URL encoding tricks cannot bypass the check.
 */
@Injectable()
export class AdminJwtGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const request = context.switchToHttp().getRequest<Request & { admin?: JwtPayload }>();

    const routePath: string = request.route?.path ?? request.path;
    if (!/^\/api\/v1\/admin(\/|$)/.test(routePath)) return true;

    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const [scheme, token] = request.headers.authorization?.split(' ') ?? [];
    if (scheme !== 'Bearer' || !token) {
      throw new UnauthorizedException('Missing or invalid Authorization header');
    }

    try {
      const payload = await this.jwt.verifyAsync<JwtPayload>(token);
      request.admin = { sub: payload.sub, email: payload.email };
      return true;
    } catch {
      throw new UnauthorizedException('Invalid or expired token');
    }
  }
}
