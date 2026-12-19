import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service.js';
import type { Admin } from '../generated/prisma/client.js';

/** Admin data that is safe to return from the API (no password hash). */
export type PublicAdmin = Omit<Admin, 'password'>;

const publicAdminSelect = { id: true, email: true, createdAt: true, updatedAt: true } as const;

@Injectable()
export class AdminsService {
  constructor(private readonly db: DatabaseService) {}

  /** Includes the password hash: only for credential verification. */
  findByEmailWithPassword(email: string): Promise<Admin | null> {
    return this.db.admin.findUnique({ where: { email: email.trim().toLowerCase() } });
  }

  findById(id: string): Promise<PublicAdmin | null> {
    return this.db.admin.findUnique({ where: { id }, select: publicAdminSelect });
  }
}
