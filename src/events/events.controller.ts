import { Controller, Get, Param, Query } from '@nestjs/common';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto.js';
import { EventsService } from './events.service.js';

/** Public event endpoints: only ACTIVE events are returned. */
@Controller('events')
export class EventsController {
  constructor(private readonly events: EventsService) {}

  @Get()
  findAll(@Query() query: PaginationQueryDto) {
    return this.events.findPublished(query);
  }

  @Get(':slug')
  findOne(@Param('slug') slug: string) {
    return this.events.findPublishedBySlug(slug);
  }
}
