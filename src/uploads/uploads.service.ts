import { BadGatewayException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { R2Service } from '../storage/r2.service.js';
import { AUDIO_RULE, IMAGE_RULE, IncomingFile, UploadRule, validateUpload } from './file-rules.js';

export interface UploadResult {
  /** R2 object key, e.g. images/2026/12/<uuid>.png */
  key: string;
  /** Public URL, or null if R2_PUBLIC_BASE_URL is not configured. */
  url: string | null;
  contentType: string;
  size: number;
}

@Injectable()
export class UploadsService {
  constructor(
    private readonly r2: R2Service,
    private readonly config: ConfigService<EnvironmentVariables, true>,
  ) {}

  uploadImage(file: IncomingFile | undefined): Promise<UploadResult> {
    return this.upload(file, IMAGE_RULE, this.config.get('MAX_IMAGE_SIZE_BYTES', { infer: true }));
  }

  uploadAudio(file: IncomingFile | undefined): Promise<UploadResult> {
    return this.upload(file, AUDIO_RULE, this.config.get('MAX_AUDIO_SIZE_BYTES', { infer: true }));
  }

  private async upload(
    file: IncomingFile | undefined,
    rule: UploadRule,
    maxBytes: number,
  ): Promise<UploadResult> {
    const { key, contentType } = validateUpload(file, rule, maxBytes);
    try {
      await this.r2.putObject(key, file!.buffer, contentType);
    } catch {
      throw new BadGatewayException('The file could not be stored. Please try again later.');
    }
    return { key, url: this.r2.publicUrl(key), contentType, size: file!.size };
  }
}
