import { Controller, Get, Param, Query } from '@nestjs/common';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto.js';
import { PostsService } from './posts.service.js';

/** Public blog endpoints: only ACTIVE posts are returned. */
@Controller('posts')
export class PostsController {
  constructor(private readonly posts: PostsService) {}

  @Get()
  findAll(@Query() query: PaginationQueryDto) {
    return this.posts.findPublished(query);
  }

  @Get(':slug')
  findOne(@Param('slug') slug: string) {
    return this.posts.findPublishedBySlug(slug);
  }
}
