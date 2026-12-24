import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { parseDurationToSeconds } from '../common/utils/duration.js';
import type { EnvironmentVariables } from '../config/env.validation.js';
import { DatabaseService } from '../database/database.service.js';
import { SubscriberStatus } from '../generated/prisma/enums.js';
import { MailService } from '../mail/mail.service.js';
import { subscriptionConfirmationEmail, unsubscribeConfirmationEmail } from '../mail/templates.js';
import { isUniqueViolation } from '../common/utils/prisma-errors.js';
import {
  createUnsubscribeToken,
  generateConfirmationToken,
  hashToken,
  verifyUnsubscribeToken,
} from './subscription-tokens.js';
import { pageArgs, paginate, PaginationQueryDto } from '../common/dto/pagination-query.dto.js';
import { Prisma } from '../generated/prisma/client.js';

/**
 * A new confirmation email is not sent if the previous one was issued less
 * than this many seconds ago (protects inboxes from "resend" spamming).
 */
export const RESEND_COOLDOWN_SECONDS = 60;

/**
 * Generic response for new, PENDING and UNSUBSCRIBED addresses (sent, resent
 * or skipped during the cooldown alike).
 */
export const SUBSCRIBE_RESPONSE = {
  message: 'If this email address can be subscribed, a confirmation email has been sent.',
};

/** Response for an address that is already ACTIVE (no email is sent). */
export const SUBSCRIBED_RESPONSE = {
  message: 'You are already subscribed, Thank You!',
};

/** Frontend routes that receive the token and call the API. */
export const CONFIRM_PATH = '/subscription/confirm';
export const UNSUBSCRIBE_PATH = '/subscription/unsubscribe';

@Injectable()
export class SubscribersService {
  private readonly logger = new Logger(SubscribersService.name);
  private readonly frontendUrl: string;
  private readonly tokenSecret: string;
  private readonly tokenTtlSeconds: number;
  private readonly tokenTtlText: string;
  private readonly siteOwner: string;

  constructor(
    private readonly db: DatabaseService,
    private readonly mail: MailService,
    config: ConfigService<EnvironmentVariables, true>,
  ) {
    this.frontendUrl = config.get('FRONTEND_URL', { infer: true }).replace(/\/+$/, '');
    this.tokenSecret = config.get('SUBSCRIPTION_TOKEN_SECRET', { infer: true });
    this.tokenTtlText = config.get('SUBSCRIPTION_TOKEN_EXPIRES_IN', { infer: true });
    this.tokenTtlSeconds = parseDurationToSeconds(this.tokenTtlText)!;
    this.siteOwner = config.get('MAIL_FROM_NAME', { infer: true });
  }

  /**
   * Starts (or restarts) a subscription:
   * - new email            -> PENDING record + confirmation email
   * - PENDING              -> new token and expiry + new email ("resend"),
   *                           unless the last one was sent < 60 s ago
   * - UNSUBSCRIBED         -> back to PENDING + confirmation email
   * - ACTIVE               -> nothing happens, SUBSCRIBED_RESPONSE is returned
   * Every other case returns the generic SUBSCRIBE_RESPONSE.
   */
  async subscribe(email: string, now: Date = new Date()): Promise<typeof SUBSCRIBE_RESPONSE> {
    const existing = await this.db.subscriber.findUnique({ where: { email } });

    if (existing?.status === SubscriberStatus.ACTIVE) return SUBSCRIBED_RESPONSE;
    if (
      existing?.status === SubscriberStatus.PENDING &&
      this.isInCooldown(existing.verificationTokenExpiresAt, now)
    ) {
      return SUBSCRIBE_RESPONSE;
    }

    const { token, hash } = generateConfirmationToken();
    const tokenFields = {
      status: SubscriberStatus.PENDING,
      verificationToken: hash,
      verificationTokenExpiresAt: new Date(now.getTime() + this.tokenTtlSeconds * 1000),
    };

    try {
      if (existing) {
        await this.db.subscriber.update({ where: { id: existing.id }, data: tokenFields });
      } else {
        await this.db.subscriber.create({ data: { email, ...tokenFields } });
      }
    } catch (error) {
      // A parallel request created the same email first: treat it as handled.
      if (isUniqueViolation(error)) return SUBSCRIBE_RESPONSE;
      throw error;
    }

    const content = subscriptionConfirmationEmail({
      siteOwner: this.siteOwner,
      confirmUrl: `${this.frontendUrl}${CONFIRM_PATH}?token=${token}`,
      expiresInText: this.tokenTtlText,
    });
    try {
      await this.mail.send({ to: email, ...content, category: 'subscription-confirmation' });
    } catch {
      // Drop the unsent token so the cooldown does not block an immediate retry.
      await this.db.subscriber
        .update({
          where: { email },
          data: { verificationToken: null, verificationTokenExpiresAt: null },
        })
        .catch(() => undefined);
      throw new ServiceUnavailableException(
        'The confirmation email could not be sent. Please try again later.',
      );
    }
    return SUBSCRIBE_RESPONSE;
  }

  /** Activates a PENDING subscriber whose confirmation token is valid and not expired. */
  async confirm(token: string, now: Date = new Date()): Promise<{ message: string }> {
    const subscriber = await this.db.subscriber.findFirst({
      where: {
        verificationToken: hashToken(token),
        status: SubscriberStatus.PENDING,
        verificationTokenExpiresAt: { gt: now },
      },
      select: { id: true },
    });
    if (!subscriber) {
      throw new BadRequestException('This confirmation link is invalid or has expired.');
    }

    await this.db.subscriber.update({
      where: { id: subscriber.id },
      data: {
        status: SubscriberStatus.ACTIVE,
        subscribedAt: now,
        unsubscribedAt: null,
        verificationToken: null,
        verificationTokenExpiresAt: null,
      },
    });
    return { message: 'Your subscription has been confirmed.' };
  }

  /** Unsubscribes using the signed token from notification emails. Idempotent. */
  async unsubscribe(token: string, now: Date = new Date()): Promise<{ message: string }> {
    const subscriberId = verifyUnsubscribeToken(token, this.tokenSecret);
    const subscriber = subscriberId
      ? await this.db.subscriber.findUnique({
        where: { id: subscriberId },
        select: { id: true, email: true, status: true },
      })
      : null;
    if (!subscriber) throw new BadRequestException('This unsubscribe link is invalid.');

    const response = { message: 'You have been unsubscribed.' };
    if (subscriber.status === SubscriberStatus.UNSUBSCRIBED) return response;

    await this.db.subscriber.update({
      where: { id: subscriber.id },
      data: {
        status: SubscriberStatus.UNSUBSCRIBED,
        unsubscribedAt: now,
        verificationToken: null,
        verificationTokenExpiresAt: null,
      },
    });

    // The unsubscribe itself succeeded; a failed courtesy email is only logged.
    try {
      await this.mail.send({
        to: subscriber.email,
        ...unsubscribeConfirmationEmail({ siteOwner: this.siteOwner }),
        category: 'unsubscribe-confirmation',
      });
    } catch {
      this.logger.warn('Unsubscribe confirmation email could not be sent');
    }
    return response;
  }

  /** ACTIVE subscribers only; used by the notification feature. */
  findActiveSubscribers(): Promise<{ id: string; email: string }[]> {
    return this.db.subscriber.findMany({
      where: { status: SubscriberStatus.ACTIVE },
      select: { id: true, email: true },
      orderBy: { createdAt: 'asc' },
    });
  }

  async findAllActiveSubscribersForAdmin(query: PaginationQueryDto) {
    const where: Prisma.SubscriberWhereInput = { status: SubscriberStatus.ACTIVE }
    let [items, total] = await this.db.$transaction([
      this.db.subscriber.findMany({
        where,
        orderBy: { createdAt: 'asc' },
        select: { id: true, email: true },
        ...pageArgs(query)
      }),
      this.db.subscriber.count({ where })
    ])

    return paginate(items, total, query);
  }

  buildUnsubscribeUrl(subscriberId: string): string {
    const token = createUnsubscribeToken(subscriberId, this.tokenSecret);
    return `${this.frontendUrl}${UNSUBSCRIBE_PATH}?token=${encodeURIComponent(token)}`;
  }

  /** The previous token was issued less than RESEND_COOLDOWN_SECONDS ago. */
  private isInCooldown(expiresAt: Date | null, now: Date): boolean {
    if (!expiresAt) return false;
    const issuedAt = expiresAt.getTime() - this.tokenTtlSeconds * 1000;
    return now.getTime() - issuedAt < RESEND_COOLDOWN_SECONDS * 1000;
  }
}
