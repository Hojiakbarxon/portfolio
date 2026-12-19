import { randomUUID } from 'node:crypto';
import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { AdminsService } from '../admins/admins.service.js';
import { BCRYPT_COST, verifyPassword } from '../admins/password.js';
import bcrypt from 'bcrypt';
import { parseDurationToSeconds } from '../common/utils/duration.js';
import type { EnvironmentVariables } from '../config/env.validation.js';
import type { JwtPayload } from './jwt-payload.js';

export interface LoginResult {
  accessToken: string;
  tokenType: 'Bearer';
  expiresIn: number;
}

// Hash of a random value, computed once at startup. Comparing against it when
// the email is unknown keeps response times similar for unknown emails and
// wrong passwords, so login cannot be used to discover the admin email.
const DUMMY_HASH = bcrypt.hashSync(randomUUID(), BCRYPT_COST);

@Injectable()
export class AuthService {
  constructor(
    private readonly admins: AdminsService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  async login(email: string, password: string): Promise<LoginResult> {
    const admin = await this.admins.findByEmailWithPassword(email);
    const passwordOk = await verifyPassword(password, admin?.password ?? DUMMY_HASH);
    if (!admin || !passwordOk) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const payload: JwtPayload = { sub: admin.id, email: admin.email };
    const expiresIn = parseDurationToSeconds(this.config.get('JWT_EXPIRES_IN', { infer: true }))!;
    const accessToken = await this.jwt.signAsync(payload, { expiresIn });
    return { accessToken, tokenType: 'Bearer', expiresIn };
  }
}
