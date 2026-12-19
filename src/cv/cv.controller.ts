import { Controller, Get } from '@nestjs/common';
import { CvService } from './cv.service.js';

/** Public: metadata and download URL of the currently active CV. */
@Controller('cv')
export class CvController {
  constructor(private readonly cv: CvService) {}

  @Get()
  findActive() {
    return this.cv.findActive();
  }
}
