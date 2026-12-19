import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  NotFoundException,
  Post,
  UseGuards,
} from '@nestjs/common';
import { AdminsService, PublicAdmin } from '../admins/admins.service.js';
import { CurrentAdmin } from '../common/decorators/current-admin.decorator.js';
import { Public } from '../common/decorators/public.decorator.js';
import { AuthService, LoginResult } from './auth.service.js';
import { LoginDto } from './dto/login.dto.js';
import type { JwtPayload } from './jwt-payload.js';
import { Throttle, ThrottlerGuard } from '@nestjs/throttler';

@Controller('admin/auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly admins: AdminsService,
  ) { }

  @Public()
  @Post('login')
  @UseGuards(ThrottlerGuard)
  @Throttle({ default: { limit: process.env.NODE_ENV == 'test' ? 100 : 3, ttl: 60_000 } })
  @HttpCode(HttpStatus.OK)
  login(@Body() dto: LoginDto): Promise<LoginResult> {
    return this.auth.login(dto.email, dto.password);
  }

  @Get('me')
  async me(@CurrentAdmin() admin: JwtPayload): Promise<PublicAdmin> {
    const found = await this.admins.findById(admin.sub);
    if (!found) throw new NotFoundException('Admin not found');
    return found;
  }
}
