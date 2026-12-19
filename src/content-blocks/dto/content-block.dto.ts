import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEnum,
  IsIn,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUrl,
  Matches,
  MaxLength,
  Validate,
  ValidateNested,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { ContentBlockType } from '../../generated/prisma/enums.js';
import { HTTP_URL_OPTIONS } from '../../common/validation/decorators.js';
import { extractYouTubeVideoId } from '../youtube.js';

/*
 * Data contracts for rich content blocks (post/event descriptions).
 * Media blocks store absolute http(s) URLs, typically the `url` returned by
 * the upload endpoints.
 */

export class TextBlockData {
  /** HTML from the rich-text editor. Sanitized by the backend before saving. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(100_000)
  content: string;
}

export class ImageItem {
  @IsUrl(HTTP_URL_OPTIONS)
  @MaxLength(2048)
  url: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  alt: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  caption?: string | null;
}

export class ImageBlockData extends ImageItem {}

export const GALLERY_LAYOUTS = ['HORIZONTAL'] as const;

export class ImageGalleryBlockData {
  @IsIn(GALLERY_LAYOUTS)
  layout: (typeof GALLERY_LAYOUTS)[number];

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ImageItem)
  images: ImageItem[];
}

@ValidatorConstraint({ name: 'isYouTubeUrl' })
class IsYouTubeUrlConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return typeof value === 'string' && extractYouTubeVideoId(value) !== null;
  }
  defaultMessage(): string {
    return '$property must be a valid https YouTube video URL';
  }
}

export const VIDEO_PROVIDERS = ['YOUTUBE'] as const;

export class VideoBlockData {
  @IsIn(VIDEO_PROVIDERS)
  provider: (typeof VIDEO_PROVIDERS)[number];

  @IsString()
  @MaxLength(2048)
  @Validate(IsYouTubeUrlConstraint)
  url: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  caption?: string | null;
}

export class AudioBlockData {
  @IsUrl(HTTP_URL_OPTIONS)
  @MaxLength(2048)
  url: string;

  @IsOptional()
  @IsString()
  @MaxLength(255)
  title?: string | null;

  @IsOptional()
  @IsString()
  @Matches(/^audio\/[a-z0-9.+-]+$/i, { message: 'mimeType must be an audio MIME type' })
  mimeType?: string | null;
}

export class CodeBlockData {
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  language: string;

  /** Stored exactly as submitted (whitespace and newlines preserved). */
  @IsString()
  @IsNotEmpty()
  @MaxLength(100_000)
  code: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  caption?: string | null;
}

/** Placeholder used when `type` is invalid; the enum error is reported instead. */
class UnknownBlockData {}

export const BLOCK_DATA_CLASSES: Record<ContentBlockType, new () => object> = {
  TEXT: TextBlockData,
  IMAGE: ImageBlockData,
  IMAGE_GALLERY: ImageGalleryBlockData,
  VIDEO: VideoBlockData,
  AUDIO: AudioBlockData,
  CODE: CodeBlockData,
};

/**
 * One block as submitted by the editor. `position` is not accepted: the
 * order of the `descriptions` array defines it (index + 1).
 */
export class ContentBlockDto {
  @IsEnum(ContentBlockType)
  type: ContentBlockType;

  // The data class is chosen from the sibling `type` field, so each block's
  // payload is validated against the contract for its type.
  @IsObject()
  @ValidateNested()
  @Type((options) => {
    const type = (options?.object as { type?: unknown } | undefined)?.type;
    return BLOCK_DATA_CLASSES[type as ContentBlockType] ?? UnknownBlockData;
  })
  data: object;
}

export const MAX_BLOCKS = 200;
