import { IsEnum } from 'class-validator';
import { ContentStatus } from '../../generated/prisma/enums.js';

export class UpdateStatusDto {
  @IsEnum(ContentStatus)
  status: ContentStatus;
}
