import { vi } from 'vitest';
import type { DatabaseService } from '../../src/database/database.service.js';

type ModelMock = Record<string, ReturnType<typeof vi.fn>>;

const modelMethods = [
  'findMany',
  'findFirst',
  'findUnique',
  'findUniqueOrThrow',
  'count',
  'create',
  'createMany',
  'update',
  'updateMany',
  'upsert',
  'delete',
  'deleteMany',
];

function modelMock(): ModelMock {
  return Object.fromEntries(modelMethods.map((name) => [name, vi.fn()]));
}

/**
 * Minimal in-memory stand-in for DatabaseService used by unit tests.
 * `$transaction` supports both the array form and the callback form; the
 * callback receives the same mock as its transaction client.
 */
export function createMockDatabase() {
  const db = {
    admin: modelMock(),
    subscriber: modelMock(),
    post: modelMock(),
    postDescription: modelMock(),
    event: modelMock(),
    eventDescription: modelMock(),
    project: modelMock(),
    cvDocument: modelMock(),
    $transaction: vi.fn(async (arg: unknown) =>
      typeof arg === 'function' ? arg(db) : Promise.all(arg as Promise<unknown>[]),
    ),
  };
  return db as typeof db & { asService: () => DatabaseService };
}

export function asDatabaseService(mock: ReturnType<typeof createMockDatabase>): DatabaseService {
  return mock as unknown as DatabaseService;
}
