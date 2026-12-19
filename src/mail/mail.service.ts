import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EnvironmentVariables } from '../config/env.validation.js';

export const MAILTRAP_SEND_URL = 'https://send.api.mailtrap.io/api/send';
const REQUEST_TIMEOUT_MS = 10_000;

export interface MailAddress {
  email: string;
  name?: string;
}

export interface SendMailOptions {
  to: string | MailAddress;
  subject: string;
  html: string;
  /** Plain-text alternative (recommended for deliverability). */
  text?: string;
  /** Defaults to MAIL_FROM_EMAIL / MAIL_FROM_NAME. */
  from?: MailAddress;
  /** Optional Mailtrap category, e.g. "subscription-confirmation". */
  category?: string;
}

/** Thrown when Mailtrap does not accept an email. Never contains the API token. */
export class MailDeliveryError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly providerErrors: string[] = [],
  ) {
    super(message);
    this.name = 'MailDeliveryError';
  }
}

/**
 * The single place that talks to the Mailtrap Email Sending API (native
 * fetch, Bearer token). All other services send email through this class.
 */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);
  private readonly token: string;
  private readonly defaultFrom: MailAddress;

  constructor(config: ConfigService<EnvironmentVariables, true>) {
    this.token = config.get('MAILTRAP_TOKEN', { infer: true });
    this.defaultFrom = {
      email: config.get('MAIL_FROM_EMAIL', { infer: true }),
      name: config.get('MAIL_FROM_NAME', { infer: true }),
    };
  }

  async send(options: SendMailOptions): Promise<void> {
    const to = typeof options.to === 'string' ? { email: options.to } : options.to;
    const body = {
      from: options.from ?? this.defaultFrom,
      to: [to],
      subject: options.subject,
      html: options.html,
      ...(options.text ? { text: options.text } : {}),
      ...(options.category ? { category: options.category } : {}),
    };

    let response: Response;
    try {
      response = await fetch(MAILTRAP_SEND_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.token}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      this.logger.error(`Mailtrap request failed: ${reason}`);
      throw new MailDeliveryError(`Email request could not be sent: ${reason}`);
    }

    const payload = (await response.json().catch(() => null)) as {
      success?: boolean;
      errors?: unknown;
    } | null;

    if (!response.ok || payload?.success === false) {
      const providerErrors = Array.isArray(payload?.errors)
        ? payload.errors.map(String)
        : typeof payload?.errors === 'string'
          ? [payload.errors]
          : [];
      const detail = providerErrors.length ? `: ${providerErrors.join('; ')}` : '';
      this.logger.error(`Mailtrap rejected email (HTTP ${response.status})${detail}`);
      throw new MailDeliveryError(
        `Mailtrap rejected the email (HTTP ${response.status})${detail}`,
        response.status,
        providerErrors,
      );
    }
  }
}
