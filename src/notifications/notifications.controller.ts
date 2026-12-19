import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { CreateNotificationDto } from './dto/create-notification.dto.js';
import { NotificationsService } from './notifications.service.js';

/** Admin-only (global AdminJwtGuard). Never triggered automatically. */
@Controller('admin/notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Post()
  @HttpCode(HttpStatus.OK)
  notify(@Body() dto: CreateNotificationDto) {
    return this.notifications.notify(dto.type, dto.resourceId);
  }
}
