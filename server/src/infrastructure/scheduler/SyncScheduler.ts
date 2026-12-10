import { schedule } from 'node-cron';
import type { IGitSyncService } from '../../modules/git/service/GitSyncService.js';

export class SyncScheduler {
  private running = false;

  constructor(
    private readonly cronExpression: string,
    private readonly gitSyncService: IGitSyncService,
  ) {}

  start(): void {
    schedule(this.cronExpression, () => {
      if (this.running) return;
      this.running = true;
      void this.gitSyncService
        .syncAll()
        .catch((error: unknown) => console.error(error))
        .finally(() => {
          this.running = false;
        });
    });
  }
}

export async function startSyncSchedulerAfterRecovery(
  repository: { failInterruptedRuns(): Promise<void> },
  scheduler: Pick<SyncScheduler, 'start'>,
): Promise<void> {
  await repository.failInterruptedRuns();
  scheduler.start();
}
