import { AppError } from '../../../common/http/errors.js';
import { EventBus } from '../../../common/event/EventBus.js';
import { GitSyncCompletedEvent } from '../../../common/event/GitSyncCompletedEvent.js';
import { RepoAccessLostEvent } from '../../../common/event/RepoAccessLostEvent.js';
import type { SyncRun, SyncTrigger } from '../domain/SyncRun.js';
import type { SyncTarget } from '../domain/SyncTarget.js';
import type { IGitSyncRepository } from '../repository/GitSyncRepository.js';
import {
  GitHubTemporaryException,
  RateLimitException,
  RepoAccessLostException,
  type IGitSource,
} from '../../../subsystem/github/IGitSource.js';

const LOOKBACK_MS = 7 * 24 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const HO_CHI_MINH_OFFSET_MS = 7 * 60 * 60 * 1000;

export interface IGitSyncService {
  syncAll(): Promise<void>;
  syncRepository(gitRepositoryId: string, trigger: SyncTrigger): Promise<SyncRun>;
  /** Records the RUNNING run and returns it; the fetch continues in the background (202 in spec/07-api.md). */
  startSync(gitRepositoryId: string, trigger: SyncTrigger): Promise<SyncRun>;
}

export class GitSyncService implements IGitSyncService {
  constructor(
    private readonly repository: IGitSyncRepository,
    private readonly source: IGitSource,
    private readonly events: EventBus,
  ) {}

  async syncAll(): Promise<void> {
    const targets = await this.repository.listSyncTargets();
    for (const target of targets) {
      try {
        await this.syncTarget(target, 'SCHEDULED');
      } catch (error) {
        if (!(error instanceof AppError && error.code === 'ALREADY_RUNNING')) {
          console.error(error);
        }
      }
    }
  }

  async syncRepository(gitRepositoryId: string, trigger: SyncTrigger): Promise<SyncRun> {
    return this.syncTarget(await this.findTarget(gitRepositoryId), trigger);
  }

  async startSync(gitRepositoryId: string, trigger: SyncTrigger): Promise<SyncRun> {
    const target = await this.findTarget(gitRepositoryId);
    const run = await this.repository.startRun(gitRepositoryId, trigger);
    void this.execute(target, run).catch((error: unknown) => console.error(error));
    return run;
  }

  private async findTarget(gitRepositoryId: string): Promise<SyncTarget> {
    const target = (await this.repository.listSyncTargets()).find(
      (candidate) => candidate.repo.gitRepositoryId === gitRepositoryId,
    );
    if (!target) throw new AppError('NOT_FOUND', 'Active GitHub repository was not found');
    return target;
  }

  private async syncTarget(target: SyncTarget, trigger: SyncTrigger): Promise<SyncRun> {
    const run = await this.repository.startRun(target.repo.gitRepositoryId, trigger);
    return this.execute(target, run);
  }

  private async execute(target: SyncTarget, run: SyncRun): Promise<SyncRun> {
    try {
      const lastSuccessfulSync = await this.repository.lastSuccessfulSync(
        target.repo.gitRepositoryId,
      );
      const projectStart = target.projectStartDate.getTime() - HO_CHI_MINH_OFFSET_MS;
      const since = new Date(
        Math.max(
          projectStart,
          lastSuccessfulSync ? lastSuccessfulSync.getTime() - LOOKBACK_MS : projectStart,
        ),
      );
      const until = new Date(target.projectEndDate.getTime() + DAY_MS - HO_CHI_MINH_OFFSET_MS - 1);

      const changes = await this.source.fetchChanges(
        target.repo,
        { since, until },
        await this.repository.knownShas(target.repo.gitRepositoryId),
      );
      await this.repository.saveChanges(target.repo.gitRepositoryId, changes);
      const completed = await this.repository.finishRun(run.id, 'SUCCEEDED');
      this.events.publish(
        new GitSyncCompletedEvent(target.projectId, target.repo.gitRepositoryId, run.id),
      );
      return completed;
    } catch (error) {
      if (error instanceof RepoAccessLostException) {
        const leaderUserId = await this.repository.markAccessLost(target.repo.gitRepositoryId);
        const failed = await this.repository.finishRun(run.id, 'FAILED', 'access lost');
        // Sent once: a lost repository is no longer a sync target until it is linked again.
        this.events.publish(
          new RepoAccessLostEvent(
            target.groupId,
            target.repo.gitRepositoryId,
            target.repo.fullName,
            leaderUserId,
          ),
        );
        return failed;
      }
      if (error instanceof RateLimitException || error instanceof GitHubTemporaryException) {
        return this.repository.finishRun(run.id, 'FAILED', error.message);
      }
      await this.repository.finishRun(
        run.id,
        'FAILED',
        error instanceof Error ? error.message : 'Unexpected GitHub sync failure',
      );
      throw error;
    }
  }
}
