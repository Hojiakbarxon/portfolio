import { IsNotEmpty, IsOptional, IsString, IsUrl, Matches, MaxLength } from 'class-validator';
import { HTTP_URL_OPTIONS, SLUG_PATTERN, Trim } from '../../common/validation/decorators.js';

export class CreateProjectDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(255)
  title: string;

  @Trim()
  @IsString()
  @MaxLength(255)
  @Matches(SLUG_PATTERN, { message: 'slug must be lower-case kebab-case (e.g. my-project)' })
  slug: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(5000)
  about: string;

  /** Longer rich-text (HTML) description, sanitized on the backend before saving. */
  @IsOptional()
  @IsString()
  @MaxLength(50_000)
  description?: string | null;

  /** Public image URL, e.g. the `url` returned by POST /admin/uploads/images. */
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
