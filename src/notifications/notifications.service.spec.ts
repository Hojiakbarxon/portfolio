import { BadGatewayException, BadRequestException, NotFoundException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { asDatabaseService, createMockDatabase } from '../../test/utils/mock-database.js';
import { mockConfig } from '../../test/utils/mock-config.js';
import type { MailService } from '../mail/mail.service.js';
import type { SubscribersService } from '../subscribers/subscribers.service.js';
import { NotificationsService } from './notifications.service.js';

const ID = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d';
const subscribersList = [
  { id: 's1', email: 'one@example.com' },
  { id: 's2', email: 'two@example.com' },
];

describe('NotificationsService', () => {
  let db: ReturnType<typeof createMockDatabase>;
  let mail: { send: ReturnType<typeof vi.fn> };
  let subscribers: {
    findActiveSubscribers: ReturnType<typeof vi.fn>;
    buildUnsubscribeUrl: ReturnType<typeof vi.fn>;
  };
  let service: NotificationsService;

  beforeEach(() => {
    db = createMockDatabase();
    mail = { send: vi.fn().mockResolvedValue(undefined) };
    subscribers = {
      findActiveSubscribers: vi.fn().mockResolvedValue(subscribersList),
      buildUnsubscribeUrl: vi.fn(
        (id: string) => `http://localhost:5173/subscription/unsubscribe?token=${id}`,
      ),
    };
    service = new NotificationsService(
      asDatabaseService(db),
      subscribers as unknown as SubscribersService,
      mail as unknown as MailService,
      mockConfig(),
    );
  });

  it.each([
    ['POST', 'post', 'http://localhost:5173/blog/my-slug', 'New blog post from Hojiakbar!'],
    ['EVENT', 'event', 'http://localhost:5173/events/my-slug', 'New event from Hojiakbar!'],
    ['PROJECT', 'project', 'http://localhost:5173/projects/my-slug', 'New project from Hojiakbar!'],
  ] as const)(
    'resolves a %s from its table and emails every active subscriber',
    async (type, model, url, subject) => {
      db[model].findUnique.mockResolvedValue({
        title: 'My title',
        slug: 'my-slug',
        status: 'ACTIVE',
      });

      const result = await service.notify(type, ID);

      expect(db[model].findUnique).toHaveBeenCalledWith({
        where: { id: ID },
        select: { title: true, slug: true, status: true },
      });
      expect(result).toEqual({
        type,
        resourceId: ID,
        title: 'My title',
        url,
        recipients: 2,
        sent: 2,
      });
      expect(mail.send).toHaveBeenCalledTimes(2);
      const first = mail.send.mock.calls[0][0];
      expect(first).toMatchObject({ to: 'one@example.com', subject });
      expect(first.html).toContain(`href="${url}"`);
      expect(first.html).toContain('subscription/unsubscribe?token=s1');
      expect(mail.send.mock.calls[1][0].html).toContain('subscription/unsubscribe?token=s2');
    },
  );

  it('returns 404 when the resource does not exist', async () => {
    db.post.findUnique.mockResolvedValue(null);
    await expect(service.notify('POST', ID)).rejects.toBeInstanceOf(NotFoundException);
    expect(mail.send).not.toHaveBeenCalled();
  });

  it('rejects INACTIVE resources without sending anything', async () => {
    db.event.findUnique.mockResolvedValue({ title: 'Draft', slug: 'draft', status: 'INACTIVE' });
    await expect(service.notify('EVENT', ID)).rejects.toBeInstanceOf(BadRequestException);
    expect(subscribers.findActiveSubscribers).not.toHaveBeenCalled();
    expect(mail.send).not.toHaveBeenCalled();
  });

  it('succeeds with zero recipients when nobody is subscribed', async () => {
    db.project.findUnique.mockResolvedValue({ title: 'P', slug: 'p', status: 'ACTIVE' });
    subscribers.findActiveSubscribers.mockResolvedValue([]);
    await expect(service.notify('PROJECT', ID)).resolves.toMatchObject({ recipients: 0, sent: 0 });
  });

  it('does not report success when any email fails', async () => {
    db.post.findUnique.mockResolvedValue({ title: 'T', slug: 't', status: 'ACTIVE' });
    mail.send.mockResolvedValueOnce(undefined).mockRejectedValueOnce(new Error('provider down'));
    const error = await service.notify('POST', ID).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(BadGatewayException);
    expect((error as Error).message).toBe('Email delivery failed for 1 of 2 subscribers (1 sent).');
  });
});
