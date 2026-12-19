import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { validateEnv } from './config/env.validation.js';
import { AuthModule } from './auth/auth.module.js';
import { DatabaseModule } from './database/database.module.js';
import { EventsModule } from './events/events.module.js';
import { PostsModule } from './posts/posts.module.js';
import { ProjectsModule } from './projects/projects.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // Variables already present in process.env take precedence over the file.
      envFilePath: process.env.ENV_FILE ?? '.env',
      validate: validateEnv,
    }),
    DatabaseModule,
    AuthModule,
    PostsModule,
    EventsModule,
    ProjectsModule,
  ],
})
export class AppModule {}
