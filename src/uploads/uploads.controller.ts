import { Controller, Post, UploadedFile, UseInterceptors } from '@nestjs/common';
import { CvService } from '../cv/cv.service.js';
import type { IncomingFile } from './file-rules.js';
import { FileUploadInterceptor } from './file-upload.interceptor.js';
import { UploadsService } from './uploads.service.js';

/**
 * Admin uploads (JWT required via the global AdminJwtGuard).
 * Each endpoint expects multipart/form-data with a single `file` field.
 */
@Controller('admin/uploads')
export class UploadsController {
  constructor(
    private readonly uploads: UploadsService,
    private readonly cv: CvService,
  ) {}

  /** JPEG, PNG, GIF, WebP or AVIF -> R2 `images/`. */
  @Post('images')
  @UseInterceptors(FileUploadInterceptor('MAX_IMAGE_SIZE_BYTES'))
  uploadImage(@UploadedFile() file?: IncomingFile) {
    return this.uploads.uploadImage(file);
  }

  /** MP3, WAV, OGG or M4A -> R2 `audios/` (for AUDIO content blocks). */
  @Post('audios')
  @UseInterceptors(FileUploadInterceptor('MAX_AUDIO_SIZE_BYTES'))
  uploadAudio(@UploadedFile() file?: IncomingFile) {
    return this.uploads.uploadAudio(file);
  }

  /** PDF only -> R2 `cv/`; becomes the active CV. */
  @Post('cv')
  @UseInterceptors(FileUploadInterceptor('MAX_CV_SIZE_BYTES'))
  uploadCv(@UploadedFile() file?: IncomingFile) {
    return this.cv.upload(file);
  }
}
