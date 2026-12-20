import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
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

export class CreatePostDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title: string;

  @Trim()
  @IsString()
  @MaxLength(255)
  @Matches(SLUG_PATTERN, { message: 'slug must be lower-case kebab-case (e.g. my-first-post)' })
  slug: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  about: string;

  @IsOptional()
  @IsUrl(HTTP_URL_OPTIONS)
  @MaxLength(1024)
  coverImage?: string | null;

  /** Ordered blocks; array order defines `position`. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(MAX_BLOCKS)
  @ValidateNested({ each: true })
  @Type(() => ContentBlockDto)
  descriptions?: ContentBlockDto[];
}
