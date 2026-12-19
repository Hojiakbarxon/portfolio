import {
  CallHandler,
  ExecutionContext,
  Injectable,
  mixin,
  NestInterceptor,
  Type,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FileInterceptor } from '@nestjs/platform-express';
import type { EnvironmentVariables } from '../config/env.validation.js';

type SizeLimitKey = 'MAX_IMAGE_SIZE_BYTES' | 'MAX_AUDIO_SIZE_BYTES' | 'MAX_CV_SIZE_BYTES';

/**
 * FileInterceptor for the multipart `file` field whose size limit comes from
 * configuration. Files are kept in memory; a file over the limit is rejected
 * by Multer with 413 Payload Too Large before it is fully buffered.
 */
export function FileUploadInterceptor(limitKey: SizeLimitKey): Type<NestInterceptor> {
  @Injectable()
  class ConfiguredFileInterceptor implements NestInterceptor {
    private readonly delegate: NestInterceptor;

    constructor(config: ConfigService<EnvironmentVariables, true>) {
      const Interceptor = FileInterceptor('file', {
        limits: { fileSize: config.get(limitKey, { infer: true }), files: 1 },
      });
      this.delegate = new Interceptor();
    }

    intercept(context: ExecutionContext, next: CallHandler) {
      return this.delegate.intercept(context, next);
    }
  }
  return mixin(ConfiguredFileInterceptor);
}
