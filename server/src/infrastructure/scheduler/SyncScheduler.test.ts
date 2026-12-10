import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { IGitSyncService } from '../../modules/git/service/GitSyncService.js';
import { startSyncSchedulerAfterRecovery, SyncScheduler } from './SyncScheduler.js';

const { schedule } = vi.hoisted(() => ({ schedule: vi.fn() }));
vi.mock('node-cron', () => ({ schedule }));

describe('SyncScheduler', () => {
  beforeEach(() => schedule.mockReset());

  it('skips a tick while the previous syncAll is running', async () => {
    let resolveSync: () => void = () => undefined;
    const service: IGitSyncService = {
      syncRepository: vi.fn(),
      startSync: vi.fn(),
      syncAll: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            resolveSync = resolve;
          }),
      ),
    };
    new SyncScheduler('0 */6 * * *', service).start();
    const callback = schedule.mock.calls[0][1] as () => void;

    callback();
    callback();
    expect(service.syncAll).toHaveBeenCalledOnce();

    resolveSync();
    await Promise.resolve();
    await Promise.resolve();
    callback();
    expect(service.syncAll).toHaveBeenCalledTimes(2);
  });

  it('fails interrupted runs before starting the scheduler', async () => {
    const order: string[] = [];
    const repository = {
      failInterruptedRuns: vi.fn(async () => {
        order.push('recovered');
      }),
    };
    const scheduler = {
      start: vi.fn(() => {
        order.push('started');
      }),
    };

    await startSyncSchedulerAfterRecovery(repository, scheduler);

    expect(repository.failInterruptedRuns).toHaveBeenCalledOnce();
    expect(order).toEqual(['recovered', 'started']);
  });
});
