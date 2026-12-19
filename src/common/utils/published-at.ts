import { ContentStatus } from '../../generated/prisma/enums.js';

/**
 * publishedAt policy for posts, events and projects:
 * - set to "now" the first time content becomes ACTIVE;
 * - never changed by ordinary edits;
 * - kept when content is deactivated, and kept again when it is
 *   re-activated, so the original publication date is preserved.
 */
export function resolvePublishedAt(
  newStatus: ContentStatus,
  currentPublishedAt: Date | null,
  now: Date = new Date(),
): Date | null {
  if (newStatus === ContentStatus.ACTIVE && currentPublishedAt === null) return now;
  return currentPublishedAt;
}
