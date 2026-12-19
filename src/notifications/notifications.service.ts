import {
  BadGatewayException,
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { runWithConcurrency } from '../common/utils/run-with-concurrency.js';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { DatabaseService } from '../database/database.service.js';
import { ContentStatus } from '../generated/prisma/enums.js';
import { MailService } from '../mail/mail.service.js';
import { newEventEmail, newPostEmail, newProjectEmail } from '../mail/templates.js';
import { SubscribersService } from '../subscribers/subscribers.service.js';
import type { NotificationType } from './dto/create-notification.dto.js';

/** Frontend routes for each content type: `{FRONTEND_URL}{path}/{slug}`. */
export const PUBLIC_PATHS: Record<NotificationType, string> = {
  POST: '/blog',
  EVENT: '/events',
  PROJECT: '/projects',
};

const TEMPLATES = { POST: newPostEmail, EVENT: newEventEmail, PROJECT: newProjectEmail };

/** Emails are sent one per subscriber, at most this many at a time. */
const SEND_CONCURRENCY = 5;

export interface NotificationResult {
  type: NotificationType;
  resourceId: string;
  title: string;
  url: string;
  recipients: number;
  sent: number;
}

interface ResolvedResource {
  title: string;
  slug: string;
  status: ContentStatus;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  private readonly frontendUrl: string;
  private readonly siteOwner: string;

  constructor(
    private readonly db: DatabaseService,
    private readonly subscribers: SubscribersService,
    private readonly mail: MailService,
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.frontendUrl = config.get('FRONTEND_URL', { infer: true }).replace(/\/+$/, '');
    this.siteOwner = config.get('MAIL_FROM_NAME', { infer: true });
  }

  /**
   * Manually triggered "Notify Subscribers" action. The link is always built
   * from the resource's slug in the database, never taken from the client.
   */
  async notify(type: NotificationType, resourceId: string): Promise<NotificationResult> {
    const resource = await this.findResource(type, resourceId);
    if (!resource) throw new NotFoundException(`${this.label(type)} not found`);
    if (resource.status !== ContentStatus.ACTIVE) {
      throw new BadRequestException(
        `Only ACTIVE content can be announced; this ${this.label(type).toLowerCase()} is ${resource.status}`,
      );
    }

    const url = `${this.frontendUrl}${PUBLIC_PATHS[type]}/${encodeURIComponent(resource.slug)}`;
    const recipients = await this.subscribers.findActiveSubscribers();

    const results = await runWithConcurrency(recipients, SEND_CONCURRENCY, (subscriber) => {
      const content = TEMPLATES[type]({
        siteOwner: this.siteOwner,
        title: resource.title,
        url,
        unsubscribeUrl: this.subscribers.buildUnsubscribeUrl(subscriber.id),
      });
      return this.mail.send({ to: subscriber.email, ...content, category: 'new-content' });
    });

    const failed = results.filter((r) => r.status === 'rejected').length;
    const sent = results.length - failed;
    if (failed > 0) {
      this.logger.error(
        `Notification for ${type} ${resourceId}: ${failed} of ${results.length} emails failed`,
      );
      throw new BadGatewayException(
        `Email delivery failed for ${failed} of ${results.length} subscribers (${sent} sent).`,
      );
    }

    return { type, resourceId, title: resource.title, url, recipients: recipients.length, sent };
  }

  private findResource(type: NotificationType, id: string): Promise<ResolvedResource | null> {
    const select = { title: true, slug: true, status: true } as const;
    switch (type) {
      case 'POST':
        return this.db.post.findUnique({ where: { id }, select });
      case 'EVENT':
        return this.db.event.findUnique({ where: { id }, select });
      case 'PROJECT':
        return this.db.project.findUnique({ where: { id }, select });
    }
  }

  private label(type: NotificationType): string {
    return { POST: 'Post', EVENT: 'Event', PROJECT: 'Project' }[type];
  }
}
