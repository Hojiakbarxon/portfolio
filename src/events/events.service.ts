import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  pageArgs,
  paginate,
  Paginated,
  PaginationQueryDto,
} from '../common/dto/pagination-query.dto.js';
import { resolvePublishedAt } from '../common/utils/published-at.js';
import { isRecordNotFound, isUniqueViolation } from '../common/utils/prisma-errors.js';
import { blockSelect, toBlockRecords } from '../content-blocks/content-blocks.js';
import { DatabaseService } from '../database/database.service.js';
import { ContentStatus } from '../generated/prisma/enums.js';
import type { Prisma } from '../generated/prisma/client.js';
import { CreateEventDto } from './dto/create-event.dto.js';
import { UpdateEventDto } from './dto/update-event.dto.js';

const withDescriptions = {
  descriptions: { select: blockSelect, orderBy: { position: 'asc' } },
} satisfies Prisma.EventInclude;

export type EventWithDescriptions = Prisma.EventGetPayload<{ include: typeof withDescriptions }>;

const publicListSelect = {
  id: true,
  title: true,
  slug: true,
  about: true,
  coverImage: true,
  startDate: true,
  endDate: true,
  publishedAt: true,
} satisfies Prisma.EventSelect;

const publicDetailSelect = {
  ...publicListSelect,
  updatedAt: true,
  descriptions: withDescriptions.descriptions,
} satisfies Prisma.EventSelect;

/** Throws 400 when the end date is earlier than the start date. */
export function assertValidDateRange(startDate: Date, endDate: Date | null | undefined): void {
  if (endDate && endDate.getTime() < startDate.getTime()) {
    throw new BadRequestException('endDate must not be earlier than startDate');
  }
}

@Injectable()
export class EventsService {
  constructor(private readonly db: DatabaseService) { }

  // ---------- Public (ACTIVE only) ----------

  /** Newest events first (by start date). */
  async findPublished(query: PaginationQueryDto) {
    const where: Prisma.EventWhereInput = { status: ContentStatus.ACTIVE };
    const [items, total] = await this.db.$transaction([
      this.db.event.findMany({
        where,
        select: publicListSelect,
        orderBy: [{ startDate: 'desc' }, { id: 'desc' }],
        ...pageArgs(query),
      }),
      this.db.event.count({ where }),
    ]);
    return paginate(items, total, query);
  }

  async findPublishedBySlug(slug: string) {
    const event = await this.db.event.findFirst({
      where: { slug, status: ContentStatus.ACTIVE },
      select: publicDetailSelect,
    });
    if (!event) throw new NotFoundException('Event not found');
    return event;
  }

  // ---------- Admin ----------

  async findAll(query: PaginationQueryDto): Promise<Paginated<Prisma.EventModel>> {
    const [items, total] = await this.db.$transaction([
      this.db.event.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...pageArgs(query),
      }),
      this.db.event.count(),
    ]);
    return paginate(items, total, query);
  }

  async findById(id: string): Promise<EventWithDescriptions> {
    const event = await this.db.event.findUnique({ where: { id }, include: withDescriptions });
    if (!event) throw new NotFoundException('Event not found');
    return event;
  }

  /** Creates the event and all blocks in one nested write (all or nothing). */
  async create(dto: CreateEventDto): Promise<EventWithDescriptions> {
    assertValidDateRange(dto.startDate, dto.endDate);
    const blocks = toBlockRecords(dto.descriptions ?? []);
    let existed = await this.db.event.findUnique({
      where: { slug: dto.slug },
    });

    if (existed) throw new ConflictException('An event with this slug already exists');

    try {
      return await this.db.event.create({
        data: {
          title: dto.title,
          slug: dto.slug,
          about: dto.about,
          coverImage: dto.coverImage ?? null,
          startDate: dto.startDate,
          endDate: dto.endDate ?? null,
          descriptions: { create: blocks },
        },
        include: withDescriptions,
      });
    } catch (error) {
      throw this.mapWriteError(error);
    }
  }

  /**
   * Updates event fields and, when `descriptions` is provided, replaces all
   * blocks, in one transaction. The date range is checked against the
   * merged (existing + submitted) values.
   */
  async update(id: string, dto: UpdateEventDto): Promise<EventWithDescriptions> {
    const blocks = dto.descriptions ? toBlockRecords(dto.descriptions) : undefined;
    await this.findById(id);

    let { slug } = dto;


    if (slug) {
      let existed = await this.db.event.findUnique({ where: { slug } });

      if (existed && existed.id !== id) throw new ConflictException('An event with this slug already exists')
    }
    try {
      return await this.db.$transaction(async (tx) => {
        const current = await tx.event.findUniqueOrThrow({
          where: { id },
          select: { startDate: true, endDate: true },
        });
        assertValidDateRange(
          dto.startDate ?? current.startDate,
          dto.endDate === undefined ? current.endDate : dto.endDate,
        );
        if (blocks) {
          await tx.eventDescription.deleteMany({ where: { eventId: id } });
          await tx.eventDescription.createMany({
            data: blocks.map((block) => ({ ...block, eventId: id })),
          });
        }
        return tx.event.update({
          where: { id },
          data: {
            title: dto.title,
            slug: dto.slug,
            about: dto.about,
            coverImage: dto.coverImage,
            startDate: dto.startDate,
            endDate: dto.endDate,
          },
          include: withDescriptions,
        });
      });
    } catch (error) {
      throw this.mapWriteError(error);
    }
  }

  async updateStatus(id: string, status: ContentStatus): Promise<EventWithDescriptions> {
    const current = await this.db.event.findUnique({
      where: { id },
      select: { publishedAt: true },
    });
    if (!current) throw new NotFoundException('Event not found');
    return this.db.event.update({
      where: { id },
      data: { status, publishedAt: resolvePublishedAt(status, current.publishedAt) },
      include: withDescriptions,
    });
  }

  /** Deletes the event; its blocks are removed by ON DELETE CASCADE. */
  async remove(id: string): Promise<void> {
    try {
      await this.db.event.delete({ where: { id } });
    } catch (error) {
      throw this.mapWriteError(error);
    }
  }

  private mapWriteError(error: unknown): unknown {
    if (isUniqueViolation(error))
      return new ConflictException('An event with this slug already exists');
    if (isRecordNotFound(error)) return new NotFoundException('Event not found');
    return error;
  }
}
