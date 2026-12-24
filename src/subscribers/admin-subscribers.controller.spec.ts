import { RequestMethod } from '@nestjs/common';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants.js';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IS_PUBLIC_KEY } from '../common/decorators/public.decorator.js';
import { AdminSubscriberController } from './admin-subscribers.controller.js';
import type { SubscribersService } from './subscribers.service.js';

describe('AdminSubscriberController', () => {
  const service = { findAllActiveSubscribersForAdmin: vi.fn() };
  const query = { page: 2, limit: 5 };
  let controller: AdminSubscriberController;

  beforeEach(() => {
    service.findAllActiveSubscribersForAdmin.mockReset();
    controller = new AdminSubscriberController(service as unknown as SubscribersService);
  });

  it('passes the pagination query to the service and returns its result unchanged', async () => {
    const page = {
      data: [{ id: '6', email: 'f@example.com' }],
      meta: { page: 2, limit: 5, total: 6, totalPages: 2 },
    };
    service.findAllActiveSubscribersForAdmin.mockResolvedValue(page);

    await expect(controller.getAllActiveSubscribers(query)).resolves.toEqual(page);
    expect(service.findAllActiveSubscribersForAdmin).toHaveBeenCalledExactlyOnceWith(query);
  });

  it('propagates service errors', async () => {
    service.findAllActiveSubscribersForAdmin.mockRejectedValue(new Error('db down'));
    await expect(controller.getAllActiveSubscribers(query)).rejects.toThrow('db down');
  });

  it('is GET admin/subscribers/active and is not @Public, so AdminJwtGuard protects it', () => {
    const handler = AdminSubscriberController.prototype.getAllActiveSubscribers;
    expect(Reflect.getMetadata(PATH_METADATA, AdminSubscriberController)).toBe('admin/subscribers');
    expect(Reflect.getMetadata(PATH_METADATA, handler)).toBe('active');
    expect(Reflect.getMetadata(METHOD_METADATA, handler)).toBe(RequestMethod.GET);
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, handler)).toBeUndefined();
    expect(Reflect.getMetadata(IS_PUBLIC_KEY, AdminSubscriberController)).toBeUndefined();
  });
});
