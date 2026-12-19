import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDate,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { HTTP_URL_OPTIONS, SLUG_PATTERN, Trim } from '../../common/validation/decorators.js';
import { ContentBlockDto, MAX_BLOCKS } from '../../content-blocks/dto/content-block.dto.js';

export class CreateEventDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title: string;

  @Trim()
  @IsString()
  @MaxLength(255)
  @Matches(SLUG_PATTERN, { message: 'slug must be lower-case kebab-case (e.g. devfest-2026)' })
  slug: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  about: string;

  /** Public image URL, e.g. the `url` returned by POST /admin/uploads/images. */
  @IsOptional()
  @IsUrl(HTTP_URL_OPTIONS)
  @MaxLength(1024)
  coverImage?: string | null;

  /** ISO 8601 date-time, e.g. "2026-05-01T09:00:00Z". */
  @Type(() => Date)
  @IsDate()
  startDate: Date;

  /** Optional; must not be earlier than startDate. */
  @IsOptional()
  @Type(() => Date)
  @IsDate()
  endDate?: Date | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_BLOCKS)
  @ValidateNested({ each: true })
  @Type(() => ContentBlockDto)
  descriptions?: ContentBlockDto[];
}
