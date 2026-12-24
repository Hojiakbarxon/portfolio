import { BadRequestException, ServiceUnavailableException } from '@nestjs/common';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Prisma } from '../generated/prisma/client.js';
import { asDatabaseService, createMockDatabase } from '../../test/utils/mock-database.js';
import { mockConfig } from '../../test/utils/mock-config.js';
import type { MailService } from '../mail/mail.service.js';
import { createUnsubscribeToken, hashToken } from './subscription-tokens.js';
import {
  SUBSCRIBE_RESPONSE,
  SUBSCRIBED_RESPONSE,
  SubscribersService,
} from './subscribers.service.js';

const NOW = new Date('2026-12-19T12:00:00Z');
const DAY_MS = 24 * 3600 * 1000;
const ID = '5d0f3c1e-2a4b-4c6d-8e9f-0a1b2c3d4e5f';
const EMAIL = 'visitor@example.com';
const SECRET = 's'.repeat(64);

/** Extracts the raw confirmation token from the link in the sent email. */
function sentToken(send: ReturnType<typeof vi.fn>, call = 0): string {
  return /confirm\?token=([A-Za-z0-9_-]+)/.exec(send.mock.calls[call][0].text)![1];
}

describe('SubscribersService', () => {
  let db: ReturnType<typeof createMockDatabase>;
  let mail: { send: ReturnType<typeof vi.fn> };
  let service: SubscribersService;

  beforeEach(() => {
    db = createMockDatabase();
    mail = { send: vi.fn().mockResolvedValue(undefined) };
    service = new SubscribersService(
      asDatabaseService(db),
      mail as unknown as MailService,
      mockConfig(),
    );
  });

  describe('subscribe', () => {
    it('creates a PENDING subscriber with a hashed, expiring token and emails the link', async () => {
      db.subscriber.findUnique.mockResolvedValue(null);
      await expect(service.subscribe(EMAIL, NOW)).resolves.toEqual(SUBSCRIBE_RESPONSE);

      const { data } = db.subscriber.create.mock.calls[0][0];
      const token = sentToken(mail.send);
      expect(data).toEqual({
        email: EMAIL,
        status: 'PENDING',
        verificationToken: hashToken(token),
        verificationTokenExpiresAt: new Date(NOW.getTime() + DAY_MS),
      });
      expect(mail.send.mock.calls[0][0]).toMatchObject({
        to: EMAIL,
        subject: 'Confirm your subscription to Hojiakbar',
      });
      expect(mail.send.mock.calls[0][0].html).toContain(
        `http://localhost:5173/subscription/confirm?token=${token}`,
      );
    });

    it('re-issues a new token and expiry and re-sends the email for a PENDING subscriber', async () => {
      const issuedTenMinutesAgo = new Date(NOW.getTime() - 10 * 60_000 + DAY_MS);
      db.subscriber.findUnique.mockResolvedValue({
        id: ID,
        email: EMAIL,
        status: 'PENDING',
        verificationToken: 'old-hash',
        verificationTokenExpiresAt: issuedTenMinutesAgo,
      });

      await service.subscribe(EMAIL, NOW);

      const { where, data } = db.subscriber.update.mock.calls[0][0];
      expect(where).toEqual({ id: ID });
      expect(data.verificationToken).toBe(hashToken(sentToken(mail.send)));
      expect(data.verificationToken).not.toBe('old-hash');
      expect(data.verificationTokenExpiresAt).toEqual(new Date(NOW.getTime() + DAY_MS));
      expect(mail.send).toHaveBeenCalledTimes(1);
    });

    it('also re-sends when the previous token has already expired', async () => {
      db.subscriber.findUnique.mockResolvedValue({
        id: ID,
        status: 'PENDING',
        verificationTokenExpiresAt: new Date(NOW.getTime() - 1000),
      });
      await service.subscribe(EMAIL, NOW);
      expect(db.subscriber.update).toHaveBeenCalled();
      expect(mail.send).toHaveBeenCalledTimes(1);
    });

    it('does not re-send within the 60 second cooldown but returns the same response', async () => {
      db.subscriber.findUnique.mockResolvedValue({
        id: ID,
        status: 'PENDING',
        verificationTokenExpiresAt: new Date(NOW.getTime() - 30_000 + DAY_MS),
      });
      await expect(service.subscribe(EMAIL, NOW)).resolves.toEqual(SUBSCRIBE_RESPONSE);
      expect(db.subscriber.update).not.toHaveBeenCalled();
      expect(mail.send).not.toHaveBeenCalled();
    });

    it('does nothing for an ACTIVE subscriber (already-subscribed response, no email)', async () => {
      db.subscriber.findUnique.mockResolvedValue({ id: ID, status: 'ACTIVE' });
      await expect(service.subscribe(EMAIL, NOW)).resolves.toEqual(SUBSCRIBED_RESPONSE);
      expect(db.subscriber.update).not.toHaveBeenCalled();
      expect(mail.send).not.toHaveBeenCalled();
    });

    it('moves an UNSUBSCRIBED address back to PENDING and asks for confirmation again', async () => {
      db.subscriber.findUnique.mockResolvedValue({
        id: ID,
        status: 'UNSUBSCRIBED',
        verificationTokenExpiresAt: null,
      });
      await service.subscribe(EMAIL, NOW);
      expect(db.subscriber.update.mock.calls[0][0].data.status).toBe('PENDING');
      expect(mail.send).toHaveBeenCalledTimes(1);
    });

    it('treats a concurrent duplicate insert as already handled', async () => {
      db.subscriber.findUnique.mockResolvedValue(null);
      db.subscriber.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: '7' }),
      );
      await expect(service.subscribe(EMAIL, NOW)).resolves.toEqual(SUBSCRIBE_RESPONSE);
      expect(mail.send).not.toHaveBeenCalled();
    });

    it('returns 503 and clears the unsent token when the email cannot be sent', async () => {
      db.subscriber.findUnique.mockResolvedValue(null);
      db.subscriber.update.mockResolvedValue({});
      mail.send.mockRejectedValue(new Error('provider down'));
      await expect(service.subscribe(EMAIL, NOW)).rejects.toBeInstanceOf(
        ServiceUnavailableException,
      );
      expect(db.subscriber.update).toHaveBeenCalledWith({
        where: { email: EMAIL },
        data: { verificationToken: null, verificationTokenExpiresAt: null },
      });
    });
  });

  describe('confirm', () => {
    it('activates a PENDING subscriber with a valid, unexpired token', async () => {
      db.subscriber.findFirst.mockResolvedValue({ id: ID });
      await service.confirm('t'.repeat(43), NOW);

      expect(db.subscriber.findFirst.mock.calls[0][0].where).toEqual({
        verificationToken: hashToken('t'.repeat(43)),
        status: 'PENDING',
        verificationTokenExpiresAt: { gt: NOW },
      });
      expect(db.subscriber.update.mock.calls[0][0].data).toEqual({
        status: 'ACTIVE',
        subscribedAt: NOW,
        unsubscribedAt: null,
        verificationToken: null,
        verificationTokenExpiresAt: null,
      });
    });

    it('rejects an invalid or expired token', async () => {
      db.subscriber.findFirst.mockResolvedValue(null);
      await expect(service.confirm('t'.repeat(43), NOW)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(db.subscriber.update).not.toHaveBeenCalled();
    });
  });

  describe('unsubscribe', () => {
    it('unsubscribes with a valid signed token and sends a confirmation email', async () => {
      db.subscriber.findUnique.mockResolvedValue({ id: ID, email: EMAIL, status: 'ACTIVE' });
      await service.unsubscribe(createUnsubscribeToken(ID, SECRET), NOW);
      expect(db.subscriber.update.mock.calls[0][0].data).toMatchObject({
        status: 'UNSUBSCRIBED',
        unsubscribedAt: NOW,
      });
      expect(mail.send.mock.calls[0][0].subject).toBe('You have unsubscribed from Hojiakbar');
    });

    it('is idempotent for an already unsubscribed subscriber', async () => {
      db.subscriber.findUnique.mockResolvedValue({ id: ID, email: EMAIL, status: 'UNSUBSCRIBED' });
      await expect(service.unsubscribe(createUnsubscribeToken(ID, SECRET), NOW)).resolves.toEqual({
        message: 'You have been unsubscribed.',
      });
      expect(db.subscriber.update).not.toHaveBeenCalled();
      expect(mail.send).not.toHaveBeenCalled();
    });

    it('rejects a forged token without querying the database', async () => {
      await expect(
        service.unsubscribe(createUnsubscribeToken(ID, 'x'.repeat(64)), NOW),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(db.subscriber.findUnique).not.toHaveBeenCalled();
    });

    it('still succeeds when the courtesy email fails', async () => {
      db.subscriber.findUnique.mockResolvedValue({ id: ID, email: EMAIL, status: 'ACTIVE' });
      mail.send.mockRejectedValue(new Error('down'));
      await expect(service.unsubscribe(createUnsubscribeToken(ID, SECRET), NOW)).resolves.toEqual({
        message: 'You have been unsubscribed.',
      });
    });
  });

  it('returns active subscribers with only id and email, oldest first', async () => {
    const rows = [{ id: ID, email: EMAIL }];
    db.subscriber.findMany.mockResolvedValue(rows);

    await expect(service.findActiveSubscribers()).resolves.toEqual(rows);
    // Exact match: token hashes and other columns must never be selected.
    expect(db.subscriber.findMany).toHaveBeenCalledWith({
      where: { status: 'ACTIVE' },
      select: { id: true, email: true },
      orderBy: { createdAt: 'asc' },
    });
  });

  describe('findAllActiveSubscribersForAdmin', () => {
    it('returns active subscribers wrapped in data and meta', async () => {
      const rows = [{ id: ID, email: EMAIL }];
      db.subscriber.findMany.mockResolvedValue(rows);
      db.subscriber.count.mockResolvedValue(1);

      await expect(
        service.findAllActiveSubscribersForAdmin({ page: 1, limit: 10 }),
      ).resolves.toEqual({
        data: rows,
        meta: { page: 1, limit: 10, total: 1, totalPages: 1 },
      });
      expect(db.subscriber.findMany.mock.calls[0][0]).toMatchObject({
        where: { status: 'ACTIVE' },
        select: { id: true, email: true },
      });
    });

    it('loads only the requested page and counts all active subscribers', async () => {
      const rows = [{ id: ID, email: EMAIL }];
      db.subscriber.findMany.mockResolvedValue(rows);
      db.subscriber.count.mockResolvedValue(5);

      const result = await service.findAllActiveSubscribersForAdmin({ page: 3, limit: 2 });

      expect(db.subscriber.findMany.mock.calls[0][0]).toMatchObject({ skip: 4, take: 2 });
      expect(db.subscriber.count).toHaveBeenCalledWith({ where: { status: 'ACTIVE' } });
      expect(result).toEqual({
        data: rows,
        meta: { page: 3, limit: 2, total: 5, totalPages: 3 },
      });
    });
  });

  it('only loads ACTIVE subscribers for notifications and builds signed unsubscribe URLs', async () => {
    db.subscriber.findMany.mockResolvedValue([]);
    await service.findActiveSubscribers();
    expect(db.subscriber.findMany.mock.calls[0][0].where).toEqual({ status: 'ACTIVE' });

    const url = new URL(service.buildUnsubscribeUrl(ID));
    expect(url.origin + url.pathname).toBe('http://localhost:5173/subscription/unsubscribe');
    expect(url.searchParams.get('token')).toBe(createUnsubscribeToken(ID, SECRET));
  });
});
