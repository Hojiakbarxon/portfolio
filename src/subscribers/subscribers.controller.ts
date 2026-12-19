import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import { SubscribeDto } from './dto/subscribe.dto.js';
import { ConfirmQueryDto, UnsubscribeQueryDto } from './dto/token-query.dto.js';
import { SubscribersService } from './subscribers.service.js';

/** Public subscription endpoints. Subscriber data is never returned. */
@Controller('subscribers')
export class SubscribersController {
  constructor(private readonly subscribers: SubscribersService) {}

  /** Also used for "resend confirmation email". Always returns 202 with the same body. */
  @Post()
  @HttpCode(HttpStatus.ACCEPTED)
  subscribe(@Body() dto: SubscribeDto) {
    return this.subscribers.subscribe(dto.email);
  }

  @Get('confirm')
  confirm(@Query() query: ConfirmQueryDto) {
    return this.subscribers.confirm(query.token);
  }

  @Get('unsubscribe')
  unsubscribe(@Query() query: UnsubscribeQueryDto) {
    return this.subscribers.unsubscribe(query.token);
  }
}
