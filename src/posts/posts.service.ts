import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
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
import { CreatePostDto } from './dto/create-post.dto.js';
import { UpdatePostDto } from './dto/update-post.dto.js';

const withDescriptions = {
  descriptions: { select: blockSelect, orderBy: { position: 'asc' } },
} satisfies Prisma.PostInclude;

export type PostWithDescriptions = Prisma.PostGetPayload<{ include: typeof withDescriptions }>;

/** Fields shown in public post lists (no description blocks). */
const publicListSelect = {
  id: true,
  title: true,
  slug: true,
  about: true,
  publishedAt: true,
  coverImage: true,
} satisfies Prisma.PostSelect;

const publicDetailSelect = {
  ...publicListSelect,
  updatedAt: true,
  descriptions: withDescriptions.descriptions,
} satisfies Prisma.PostSelect;

@Injectable()
export class PostsService {
  constructor(private readonly db: DatabaseService) { }

  // ---------- Public (ACTIVE only) ----------

  async findPublished(query: PaginationQueryDto) {
    const where: Prisma.PostWhereInput = { status: ContentStatus.ACTIVE };
    const [items, total] = await this.db.$transaction([
      this.db.post.findMany({
        where,
        select: publicListSelect,
        orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
        ...pageArgs(query),
      }),
      this.db.post.count({ where }),
    ]);
    return paginate(items, total, query);
  }

  async findPublishedBySlug(slug: string) {
    const post = await this.db.post.findFirst({
      where: { slug, status: ContentStatus.ACTIVE },
      select: publicDetailSelect,
    });
    if (!post) throw new NotFoundException('Post not found');
    return post;
  }

  // ---------- Admin ----------

  async findAll(query: PaginationQueryDto): Promise<Paginated<Prisma.PostModel>> {
    const [items, total] = await this.db.$transaction([
      this.db.post.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...pageArgs(query),
      }),
      this.db.post.count(),
    ]);
    return paginate(items, total, query);
  }

  async findById(id: string): Promise<PostWithDescriptions> {
    const post = await this.db.post.findUnique({ where: { id }, include: withDescriptions });
    if (!post) throw new NotFoundException('Post not found');
    return post;
  }

  /** Creates the post and all blocks in one nested write (all or nothing). */
  async create(dto: CreatePostDto): Promise<PostWithDescriptions> {
    const blocks = toBlockRecords(dto.descriptions ?? []);
    let { slug } = dto;
    let existed = await this.db.post.findUnique({ where: { slug } });
    if (existed) throw new ConflictException('A post with this slug already exists');
    try {
      return await this.db.post.create({
        data: {
          title: dto.title,
          slug: dto.slug,
          about: dto.about,
          coverImage: dto.coverImage ?? null,
          // status defaults to INACTIVE in the database
          descriptions: { create: blocks },
        },
        include: withDescriptions,
      });
    } catch (error) {
      throw this.mapWriteError(error);
    }
  }

  /**
   * Updates post fields and, when `descriptions` is provided, replaces all
   * blocks (delete existing, insert new with positions 1..n). Everything runs
   * in one transaction, so a failure leaves the post unchanged.
   */
  async update(id: string, dto: UpdatePostDto): Promise<PostWithDescriptions> {
    await this.findById(id);
    
    const blocks = dto.descriptions ? toBlockRecords(dto.descriptions) : undefined;
    let { slug } = dto;
    if (slug) {
      let existed = await this.db.post.findUnique({ where: { slug } });
      if (existed && existed.id !== id) {
        throw new ConflictException(`A post with this slug already exists`)
      }
    }
    try {
      return await this.db.$transaction(async (tx) => {
        await tx.post.findUniqueOrThrow({ where: { id }, select: { id: true } });
        if (blocks) {
          await tx.postDescription.deleteMany({ where: { postId: id } });
          await tx.postDescription.createMany({
            data: blocks.map((block) => ({ ...block, postId: id })),
          });
        }
        return tx.post.update({
          where: { id },
          data: { title: dto.title, slug: dto.slug, about: dto.about, coverImage: dto.coverImage },
          include: withDescriptions,
        });
      });
    } catch (error) {
      throw this.mapWriteError(error);
    }
  }

  async updateStatus(id: string, status: ContentStatus): Promise<PostWithDescriptions> {
    const current = await this.db.post.findUnique({
      where: { id },
      select: { publishedAt: true },
    });
    if (!current) throw new NotFoundException('Post not found');
    return this.db.post.update({
      where: { id },
      data: { status, publishedAt: resolvePublishedAt(status, current.publishedAt) },
      include: withDescriptions,
    });
  }

  /** Deletes the post; its blocks are removed by ON DELETE CASCADE. */
  async remove(id: string): Promise<void> {
    try {
      await this.db.post.delete({ where: { id } });
    } catch (error) {
      throw this.mapWriteError(error);
    }
  }

  private mapWriteError(error: unknown): unknown {
    if (isUniqueViolation(error))
      return new ConflictException('A post with this slug already exists');
    if (isRecordNotFound(error)) return new NotFoundException('Post not found');
    return error;
  }
}
