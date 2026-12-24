import { Module } from '@nestjs/common';
import { SubscribersController } from './subscribers.controller.js';
import { SubscribersService } from './subscribers.service.js';
import { AdminSubscriberController } from './admin-subscribers.controller.js';

@Module({
  controllers: [SubscribersController, AdminSubscriberController],
  providers: [SubscribersService],
  exports: [SubscribersService],
})
export class SubscribersModule {}
