/**
 * HTML email templates. Every dynamic value is HTML-escaped. Each template
 * returns a subject, HTML body and plain-text alternative.
 */

export interface EmailContent {
  subject: string;
  html: string;
  text: string;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function layout(options: {
  heading: string;
  paragraphs: string[];
  button?: { label: string; url: string };
  footer?: string;
}): string {
  const paragraphs = options.paragraphs
    .map((p) => `<p style="margin:0 0 16px;line-height:1.6;color:#333333;">${p}</p>`)
    .join('');
  const button = options.button
    ? `<p style="margin:24px 0;"><a href="${escapeHtml(options.button.url)}" style="display:inline-block;padding:12px 24px;background:#111827;color:#ffffff;text-decoration:none;border-radius:6px;font-weight:600;">${escapeHtml(options.button.label)}</a></p>
<p style="margin:0 0 16px;font-size:13px;color:#666666;">If the button does not work, copy this link into your browser:<br><a href="${escapeHtml(options.button.url)}" style="color:#2563eb;word-break:break-all;">${escapeHtml(options.button.url)}</a></p>`
    : '';
  const footer = options.footer
    ? `<p style="margin:24px 0 0;padding-top:16px;border-top:1px solid #eeeeee;font-size:12px;color:#888888;">${options.footer}</p>`
    : '';
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(options.heading)}</title></head>
<body style="margin:0;padding:24px;background:#f5f5f5;font-family:Arial,Helvetica,sans-serif;">
<div style="max-width:560px;margin:0 auto;padding:32px;background:#ffffff;border-radius:8px;">
<h1 style="margin:0 0 20px;font-size:22px;color:#111827;">${escapeHtml(options.heading)}</h1>
${paragraphs}${button}${footer}
</div></body></html>`;
}

const unsubscribeFooter = (url: string) =>
  `You receive this email because you subscribed to updates from this website. <a href="${escapeHtml(url)}" style="color:#888888;">Unsubscribe</a>`;

export function subscriptionConfirmationEmail(params: {
  siteOwner: string;
  confirmUrl: string;
  expiresInText: string;
}): EmailContent {
  const owner = escapeHtml(params.siteOwner);
  return {
    subject: `Confirm your subscription to ${params.siteOwner}`,
    html: layout({
      heading: 'Confirm your subscription',
      paragraphs: [
        `Thanks for subscribing to updates from ${owner}!`,
        `Please confirm your email address. This link expires in ${escapeHtml(params.expiresInText)}.`,
      ],
      button: { label: 'Confirm subscription', url: params.confirmUrl },
      footer:
        'If you did not request this, you can ignore this email and you will not be subscribed.',
    }),
    text: `Thanks for subscribing to updates from ${params.siteOwner}!\n\nConfirm your subscription (link expires in ${params.expiresInText}):\n${params.confirmUrl}\n\nIf you did not request this, ignore this email.`,
  };
}

export type ContentKind = 'POST' | 'EVENT' | 'PROJECT';

const CONTENT_COPY: Record<ContentKind, { noun: string; subjectNoun: string; cta: string }> = {
  POST: { noun: 'blog post', subjectNoun: 'blog post', cta: 'Read the post' },
  EVENT: { noun: 'event', subjectNoun: 'event', cta: 'View the event' },
  PROJECT: { noun: 'project', subjectNoun: 'project', cta: 'View the project' },
};

/** New blog post / event / project notification. */
export function newContentEmail(params: {
  kind: ContentKind;
  siteOwner: string;
  title: string;
  url: string;
  unsubscribeUrl: string;
}): EmailContent {
  const copy = CONTENT_COPY[params.kind];
  return {
    subject: `New ${copy.subjectNoun} from ${params.siteOwner}!`,
    html: layout({
      heading: params.title,
      paragraphs: [
        `${escapeHtml(params.siteOwner)} just published a new ${copy.noun}: <strong>${escapeHtml(params.title)}</strong>.`,
      ],
      button: { label: copy.cta, url: params.url },
      footer: unsubscribeFooter(params.unsubscribeUrl),
    }),
    text: `${params.siteOwner} just published a new ${copy.noun}: ${params.title}\n\n${copy.cta}: ${params.url}\n\nUnsubscribe: ${params.unsubscribeUrl}`,
  };
}

export const newPostEmail = (p: Omit<Parameters<typeof newContentEmail>[0], 'kind'>) =>
  newContentEmail({ ...p, kind: 'POST' });
export const newEventEmail = (p: Omit<Parameters<typeof newContentEmail>[0], 'kind'>) =>
  newContentEmail({ ...p, kind: 'EVENT' });
export const newProjectEmail = (p: Omit<Parameters<typeof newContentEmail>[0], 'kind'>) =>
  newContentEmail({ ...p, kind: 'PROJECT' });

export function unsubscribeConfirmationEmail(params: { siteOwner: string }): EmailContent {
  const owner = escapeHtml(params.siteOwner);
  return {
    subject: `You have unsubscribed from ${params.siteOwner}`,
    html: layout({
      heading: 'You have been unsubscribed',
      paragraphs: [
        `You will no longer receive update emails from ${owner}.`,
        'If this was a mistake, you can subscribe again on the website at any time.',
      ],
    }),
    text: `You will no longer receive update emails from ${params.siteOwner}.\nIf this was a mistake, you can subscribe again on the website at any time.`,
  };
}
