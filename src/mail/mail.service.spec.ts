import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockConfig } from '../../test/utils/mock-config.js';
import { MAILTRAP_SEND_URL, MailDeliveryError, MailService } from './mail.service.js';

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('MailService', () => {
  const fetchMock = vi.fn();
  let service: MailService;

  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock);
    fetchMock.mockReset();
    service = new MailService(mockConfig());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('sends the email to Mailtrap with a Bearer token and the default sender', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { success: true, message_ids: ['1'] }));

    await service.send({
      to: 'visitor@example.com',
      subject: 'Hello',
      html: '<p>Hi</p>',
      text: 'Hi',
      category: 'test',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(MAILTRAP_SEND_URL);
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer test-mailtrap-token',
      'Content-Type': 'application/json',
    });
    expect(JSON.parse(init.body)).toEqual({
      from: { email: 'noreply@example.com', name: 'Hojiakbar' },
      to: [{ email: 'visitor@example.com' }],
      subject: 'Hello',
      html: '<p>Hi</p>',
      text: 'Hi',
      category: 'test',
    });
  });

  it('allows overriding the sender', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { success: true }));
    await service.send({
      to: { email: 'a@example.com', name: 'A' },
      from: { email: 'other@example.com', name: 'Other' },
      subject: 's',
      html: 'h',
    });
    const body = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(body.from).toEqual({ email: 'other@example.com', name: 'Other' });
    expect(body.to).toEqual([{ email: 'a@example.com', name: 'A' }]);
  });

  it('throws MailDeliveryError with provider errors on an unsuccessful HTTP response', async () => {
    fetchMock.mockResolvedValue(jsonResponse(401, { success: false, errors: ['Unauthorized'] }));
    const error = await service
      .send({ to: 'a@example.com', subject: 's', html: 'h' })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(MailDeliveryError);
    expect(error).toMatchObject({ status: 401, providerErrors: ['Unauthorized'] });
    expect((error as Error).message).toContain('HTTP 401');
    expect((error as Error).message).not.toContain('test-mailtrap-token');
  });

  it('throws when Mailtrap reports success: false', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { success: false, errors: ['bad recipient'] }));
    await expect(service.send({ to: 'a@example.com', subject: 's', html: 'h' })).rejects.toThrow(
      /bad recipient/,
    );
  });

  it('handles a non-JSON error body', async () => {
    fetchMock.mockResolvedValue(new Response('Bad Gateway', { status: 502 }));
    await expect(
      service.send({ to: 'a@example.com', subject: 's', html: 'h' }),
    ).rejects.toMatchObject({ name: 'MailDeliveryError', status: 502 });
  });

  it('wraps network errors in MailDeliveryError', async () => {
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    await expect(service.send({ to: 'a@example.com', subject: 's', html: 'h' })).rejects.toThrow(
      new MailDeliveryError('Email request could not be sent: fetch failed'),
    );
  });
});
