import { Module } from '@nestjs/common';
import { CvModule } from '../cv/cv.module.js';
import { UploadsController } from './uploads.controller.js';
import { UploadsService } from './uploads.service.js';

@Module({
  imports: [CvModule],
  controllers: [UploadsController],
  providers: [UploadsService],
})
export class UploadsModule {}
