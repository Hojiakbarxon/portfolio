import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env.validation.js';
import { AuthModule } from './auth/auth.module.js';
import { CvModule } from './cv/cv.module.js';
import { DatabaseModule } from './database/database.module.js';
import { EventsModule } from './events/events.module.js';
import { MailModule } from './mail/mail.module.js';
import { NotificationsModule } from './notifications/notifications.module.js';
import { PostsModule } from './posts/posts.module.js';
import { ProjectsModule } from './projects/projects.module.js';
import { StorageModule } from './storage/storage.module.js';
import { SubscribersModule } from './subscribers/subscribers.module.js';
import { UploadsModule } from './uploads/uploads.module.js';
import { ThrottlerModule } from "@nestjs/throttler"

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // Variables already present in process.env take precedence over the file.
      envFilePath: process.env.ENV_FILE ?? '.env',
      validate: validateEnv,
    }),
    ThrottlerModule.forRoot([
      {
        name: "default",
        ttl: 60_000,
        limit: 10
      }
    ]),
    DatabaseModule,
    MailModule,
    StorageModule,
    AuthModule,
    PostsModule,
    EventsModule,
    ProjectsModule,
    SubscribersModule,
    NotificationsModule,
    CvModule,
    UploadsModule,
  ],
})
export class AppModule { }
