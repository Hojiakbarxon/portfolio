import { IsNotEmpty, IsOptional, IsString, IsUrl, Matches, MaxLength } from 'class-validator';
import {
  HTTP_URL_OPTIONS,
  IsOptionalNotNull,
  SLUG_PATTERN,
  Trim,
} from '../../common/validation/decorators.js';

/**
 * Partial update. Status is changed only via PATCH /admin/projects/:id/status.
 * Nullable fields (description, coverImage, githubUrl, productionUrl) can be
 * cleared with null.
 */
export class UpdateProjectDto {
  @IsOptionalNotNull()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title?: string;

  @IsOptionalNotNull()
  @Trim()
  @IsString()
  @MaxLength(255)
  @Matches(SLUG_PATTERN, { message: 'slug must be lower-case kebab-case (e.g. my-project)' })
  slug?: string;

  @IsOptionalNotNull()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  about?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50_000)
  description?: string | null;

  @IsOptional()
  @IsUrl(HTTP_URL_OPTIONS)
  @MaxLength(1024)
  coverImage?: string | null;

  @IsOptional()
  @IsUrl(HTTP_URL_OPTIONS)
  @MaxLength(1024)
  githubUrl?: string | null;

  @IsOptional()
  @IsUrl(HTTP_URL_OPTIONS)
  @MaxLength(1024)
  productionUrl?: string | null;
}
