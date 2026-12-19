import { Controller, Get, Param, Query } from '@nestjs/common';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto.js';
import { ProjectsService } from './projects.service.js';

/** Public project endpoints: only ACTIVE projects are returned. */
@Controller('projects')
export class ProjectsController {
  constructor(private readonly projects: ProjectsService) {}

  @Get()
  findAll(@Query() query: PaginationQueryDto) {
    return this.projects.findPublished(query);
  }

  @Get(':slug')
  findOne(@Param('slug') slug: string) {
    return this.projects.findPublishedBySlug(slug);
  }
}
