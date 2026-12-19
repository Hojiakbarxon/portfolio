import { describe, expect, it } from 'vitest';
import {
  escapeHtml,
  newEventEmail,
  newPostEmail,
  newProjectEmail,
  subscriptionConfirmationEmail,
  unsubscribeConfirmationEmail,
} from './templates.js';

const params = {
  siteOwner: 'Hojiakbar',
  title: 'JWT <script>alert(1)</script>',
  url: 'http://localhost:5173/blog/jwt',
  unsubscribeUrl: 'http://localhost:5173/subscription/unsubscribe?token=abc',
};

describe('email templates', () => {
  it('escapes HTML special characters', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;',
    );
  });

  it('builds the confirmation email with the link and expiry', () => {
    const email = subscriptionConfirmationEmail({
      siteOwner: 'Hojiakbar',
      confirmUrl: 'http://localhost:5173/subscription/confirm?token=t',
      expiresInText: '24h',
    });
    expect(email.subject).toBe('Confirm your subscription to Hojiakbar');
    expect(email.html).toContain('href="http://localhost:5173/subscription/confirm?token=t"');
    expect(email.html).toContain('24h');
    expect(email.text).toContain('http://localhost:5173/subscription/confirm?token=t');
  });

  it.each([
    [newPostEmail, 'New blog post from Hojiakbar!', 'Read the post'],
    [newEventEmail, 'New event from Hojiakbar!', 'View the event'],
    [newProjectEmail, 'New project from Hojiakbar!', 'View the project'],
  ])(
    'builds content notifications with title, link and unsubscribe link',
    (template, subject, cta) => {
      const email = template(params);
      expect(email.subject).toBe(subject);
      expect(email.html).toContain(cta);
      expect(email.html).toContain(`href="${params.url}"`);
      expect(email.html).toContain(`href="${params.unsubscribeUrl}"`);
      expect(email.html).toContain('JWT &lt;script&gt;alert(1)&lt;/script&gt;');
      expect(email.html).not.toContain('<script>');
      expect(email.text).toContain(params.unsubscribeUrl);
    },
  );

  it('builds the unsubscribe confirmation email', () => {
    expect(unsubscribeConfirmationEmail({ siteOwner: 'Hojiakbar' }).subject).toBe(
      'You have unsubscribed from Hojiakbar',
    );
  });
});
