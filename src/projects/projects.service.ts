import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import {
  pageArgs,
  paginate,
  Paginated,
  PaginationQueryDto,
} from '../common/dto/pagination-query.dto.js';
import { resolvePublishedAt } from '../common/utils/published-at.js';
import { isRecordNotFound, isUniqueViolation } from '../common/utils/prisma-errors.js';
import { DatabaseService } from '../database/database.service.js';
import { ContentStatus } from '../generated/prisma/enums.js';
import type { Prisma } from '../generated/prisma/client.js';
import { CreateProjectDto } from './dto/create-project.dto.js';
import { UpdateProjectDto } from './dto/update-project.dto.js';
import { sanitizeRichText } from '../content-blocks/sanitize-html.js';

type Project = Prisma.ProjectModel;

const publicListSelect = {
  id: true,
  title: true,
  slug: true,
  about: true,
  coverImage: true,
  githubUrl: true,
  productionUrl: true,
  publishedAt: true,
} satisfies Prisma.ProjectSelect;

const publicDetailSelect = {
  ...publicListSelect,
  description: true,
  updatedAt: true,
} satisfies Prisma.ProjectSelect;

@Injectable()
export class ProjectsService {
  constructor(private readonly db: DatabaseService) { }

  // ---------- Public (ACTIVE only) ----------

  async findPublished(query: PaginationQueryDto) {
    const where: Prisma.ProjectWhereInput = { status: ContentStatus.ACTIVE };
    const [items, total] = await this.db.$transaction([
      this.db.project.findMany({
        where,
        select: publicListSelect,
        orderBy: [{ publishedAt: 'desc' }, { id: 'desc' }],
        ...pageArgs(query),
      }),
      this.db.project.count({ where }),
    ]);
    return paginate(items, total, query);
  }

  async findPublishedBySlug(slug: string) {
    const project = await this.db.project.findFirst({
      where: { slug, status: ContentStatus.ACTIVE },
      select: publicDetailSelect,
    });
    if (!project) throw new NotFoundException('Project not found');
    return project;
  }

  // ---------- Admin ----------

  async findAll(query: PaginationQueryDto): Promise<Paginated<Project>> {
    const [items, total] = await this.db.$transaction([
      this.db.project.findMany({
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...pageArgs(query),
      }),
      this.db.project.count(),
    ]);
    return paginate(items, total, query);
  }

  async findById(id: string): Promise<Project> {
    const project = await this.db.project.findUnique({ where: { id } });
    if (!project) throw new NotFoundException('Project not found');
    return project;
  }

  async create(dto: CreateProjectDto): Promise<Project> {
    let existed = await this.db.project.findUnique({ where: { slug: dto.slug } });
    if (existed) throw new ConflictException('A project with this slug already exists');

    try {
      return await this.db.project.create({
        data: {
          title: dto.title,
          slug: dto.slug,
          about: dto.about,
          description: dto.description ? sanitizeRichText(dto.description) : null,
          coverImage: dto.coverImage ?? null,
          githubUrl: dto.githubUrl ?? null,
          productionUrl: dto.productionUrl ?? null,
          // status defaults to INACTIVE in the database
        },
      });
    } catch (error) {
      throw this.mapWriteError(error);
    }
  }

  async update(id: string, dto: UpdateProjectDto): Promise<Project> {
    await this.findById(id);

    let { slug } = dto;

    if (slug) {
      let existed = await this.db.project.findUnique({ where: { slug } });
      if (existed && existed.id !== id) throw new ConflictException('A project with this slug already exists')
    }

    if (dto.description) dto.description = sanitizeRichText(dto.description);
    try {
      return await this.db.project.update({
        where: { id },
        data: {
          title: dto.title,
          slug: dto.slug,
          about: dto.about,
          description: dto.description,
          coverImage: dto.coverImage,
          githubUrl: dto.githubUrl,
          productionUrl: dto.productionUrl,
        },
      });
    } catch (error) {
      throw this.mapWriteError(error);
    }
  }

  async updateStatus(id: string, status: ContentStatus): Promise<Project> {
    const current = await this.db.project.findUnique({
      where: { id },
      select: { publishedAt: true },
    });
    if (!current) throw new NotFoundException('Project not found');
    return this.db.project.update({
      where: { id },
      data: { status, publishedAt: resolvePublishedAt(status, current.publishedAt) },
    });
  }

  async remove(id: string): Promise<void> {
    try {
      await this.db.project.delete({ where: { id } });
    } catch (error) {
      throw this.mapWriteError(error);
    }
  }

  private mapWriteError(error: unknown): unknown {
    if (isUniqueViolation(error)) {
      return new ConflictException('A project with this slug already exists');
    }
    if (isRecordNotFound(error)) return new NotFoundException('Project not found');
    return error;
  }
}
