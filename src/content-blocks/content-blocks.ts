import { BadRequestException } from '@nestjs/common';
import { instanceToPlain } from 'class-transformer';
import type { Prisma } from '../generated/prisma/client.js';
import { ContentBlockType } from '../generated/prisma/enums.js';
import type { ContentBlockDto, TextBlockData } from './dto/content-block.dto.js';
import { sanitizeRichText } from './sanitize-html.js';

/** A validated block ready to be stored in post_descriptions/event_descriptions. */
export interface BlockRecord {
  type: ContentBlockType;
  data: Prisma.InputJsonValue;
  position: number;
}

/** Fields returned for each description block. */
export const blockSelect = { id: true, type: true, data: true, position: true } as const;

/**
 * Converts validated block DTOs into rows: positions follow array order
 * starting at 1, and TEXT HTML is sanitized.
 */
export function toBlockRecords(blocks: ContentBlockDto[]): BlockRecord[] {
  return blocks.map((block, index) => {
    const data = instanceToPlain(block.data) as Record<string, unknown>;
    if (block.type === ContentBlockType.TEXT) {
      const content = sanitizeRichText((data as unknown as TextBlockData).content);
      if (content === '') {
        throw new BadRequestException(
          `descriptions.${index}: TEXT content is empty after HTML sanitization`,
        );
      }
      data.content = content;
    }
    return { type: block.type, data: data as Prisma.InputJsonValue, position: index + 1 };
  });
}
