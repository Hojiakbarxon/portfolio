import {
  BadGatewayException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isUniqueViolation } from '../common/utils/prisma-errors.js';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { DatabaseService } from '../database/database.service.js';
import { DocumentStatus } from '../generated/prisma/enums.js';
import { R2Service } from '../storage/r2.service.js';
import { CV_RULE, IncomingFile, validateUpload } from '../uploads/file-rules.js';

export interface CvResponse {
  id: string;
  version: number;
  status: DocumentStatus;
  fileKey: string;
  /** Public download URL, or null if R2_PUBLIC_BASE_URL is not configured. */
  url: string | null;
  createdAt: Date;
}

@Injectable()
export class CvService {
  private readonly logger = new Logger(CvService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly r2: R2Service,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  /**
   * Uploads a new CV PDF to R2, then in one transaction deactivates the
   * current CV and stores the new one as ACTIVE with the next version number.
   * A partial unique index guarantees at most one ACTIVE CV.
   */
  async upload(file: IncomingFile | undefined): Promise<CvResponse> {
    const { key, contentType } = validateUpload(
      file,
      CV_RULE,
      this.config.get('MAX_CV_SIZE_BYTES', { infer: true }),
    );

    try {
      await this.r2.putObject(key, file!.buffer, contentType);
    } catch {
      throw new BadGatewayException('The CV could not be stored. Please try again later.');
    }

    try {
      const document = await this.db.$transaction(async (tx) => {
        const latest = await tx.cvDocument.findFirst({
          orderBy: { version: 'desc' },
          select: { version: true },
        });
        await tx.cvDocument.updateMany({
          where: { status: DocumentStatus.ACTIVE },
          data: { status: DocumentStatus.INACTIVE },
        });
        return tx.cvDocument.create({
          data: {
            fileKey: key,
            version: (latest?.version ?? 0) + 1,
            status: DocumentStatus.ACTIVE,
          },
        });
      });
      return this.toResponse(document);
    } catch (error) {
      // Do not leave an unreferenced file behind if the metadata was not saved.
      await this.r2.deleteObject(key).catch(() => this.logger.warn(`Orphaned CV object: ${key}`));
      if (isUniqueViolation(error)) {
        throw new ConflictException('Another CV upload finished at the same time. Please retry.');
      }
      throw error;
    }
  }

  async findActive(): Promise<CvResponse> {
    const document = await this.db.cvDocument.findFirst({
      where: { status: DocumentStatus.ACTIVE },
    });
    if (!document) throw new NotFoundException('No CV is available');
    return this.toResponse(document);
  }

  private toResponse(document: {
    id: string;
    version: number;
    status: DocumentStatus;
    fileKey: string;
    createdAt: Date;
  }): CvResponse {
    return {
      id: document.id,
      version: document.version,
      status: document.status,
      fileKey: document.fileKey,
      url: this.r2.publicUrl(document.fileKey),
      createdAt: document.createdAt,
    };
  }
}
