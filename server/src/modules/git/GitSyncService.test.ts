import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '../../common/event/EventBus.js';
import { FakeGitSource } from '../../subsystem/github/FakeGitSource.js';
import type { GitChanges } from '../../subsystem/github/IGitSource.js';
import { GitSyncCompletedEvent } from '../../common/event/GitSyncCompletedEvent.js';
import { RepoAccessLostEvent } from '../../common/event/RepoAccessLostEvent.js';
import type { SyncRun, SyncRunStatus, SyncTrigger } from './domain/SyncRun.js';
import type { SyncTarget } from './domain/SyncTarget.js';
import type { IGitSyncRepository } from './repository/GitSyncRepository.js';
import { GitSyncService } from './service/GitSyncService.js';

const changes: GitChanges = {
  commits: [
    {
      sha: 'commit-sha',
      authorEmail: 'student@example.com',
      authorLogin: 'student',
      authoredAt: new Date('2026-06-10T12:00:00Z'),
      linesChanged: 10,
      isMerge: false,
    },
  ],
  pullRequests: [],
  reviews: [],
};

function target(
  gitRepositoryId = 'repository-id',
  projectStartDate = new Date('2026-01-01T00:00:00Z'),
): SyncTarget {
  return {
    repo: { gitRepositoryId, fullName: `owner/${gitRepositoryId}` },
    projectId: 'project-id',
    groupId: `group-${gitRepositoryId}`,
    projectStartDate,
    projectEndDate: new Date('2026-06-30T00:00:00Z'),
  };
}

class FakeGitSyncRepository implements IGitSyncRepository {
  readonly savedChanges: Array<{ repoId: string; changes: GitChanges }> = [];
  readonly finishedRuns: SyncRun[] = [];
  readonly accessLostRepositoryIds: string[] = [];
  readonly targets: SyncTarget[];
  private readonly runs = new Map<string, SyncRun>();
  interruptedRunRecoveryCalls = 0;
  lastSync: Date | null = null;
  shas = new Set<string>();
  private nextRunId = 0;

  constructor(targets: SyncTarget[] = [target()]) {
    this.targets = targets;
  }

  async listSyncTargets(): Promise<SyncTarget[]> {
    return this.targets;
  }

  async failInterruptedRuns(): Promise<void> {
    this.interruptedRunRecoveryCalls += 1;
  }

  async lastSuccessfulSync(): Promise<Date | null> {
    return this.lastSync;
  }

  async knownShas(): Promise<Set<string>> {
    return this.shas;
  }

  async startRun(gitRepositoryId: string, trigger: SyncTrigger): Promise<SyncRun> {
    this.nextRunId += 1;
    const run: SyncRun = {
      id: `run-${this.nextRunId}`,
      gitRepositoryId,
      trigger,
      status: 'RUNNING',
      startedAt: new Date('2026-06-10T12:00:00Z'),
      finishedAt: null,
      error: null,
    };
    this.runs.set(run.id, run);
    return run;
  }

  async finishRun(
    id: string,
    status: Exclude<SyncRunStatus, 'RUNNING'>,
    error?: string,
  ): Promise<SyncRun> {
    const started = this.runs.get(id);
    if (!started) throw new Error(`Unknown run: ${id}`);
    const run: SyncRun = {
      id,
      gitRepositoryId: started.gitRepositoryId,
      trigger: started.trigger,
      status,
      startedAt: new Date('2026-06-10T12:00:00Z'),
      finishedAt: new Date('2026-06-10T12:01:00Z'),
      error: error ?? null,
    };
    this.finishedRuns.push(run);
    return run;
  }

  async saveChanges(gitRepositoryId: string, value: GitChanges): Promise<void> {
    this.savedChanges.push({ repoId: gitRepositoryId, changes: value });
  }

  async markAccessLost(gitRepositoryId: string): Promise<string | null> {
    this.accessLostRepositoryIds.push(gitRepositoryId);
    return 'leader-id';
  }
}

function makeService(
  repository: FakeGitSyncRepository,
  source: FakeGitSource,
  events = new EventBus(),
) {
  return { service: new GitSyncService(repository, source, events), events };
}

describe('GitSyncService', () => {
  it('startSync returns the RUNNING run at once and finishes in the background', async () => {
    const repository = new FakeGitSyncRepository();
    const { service } = makeService(repository, new FakeGitSource(changes));

    const run = await service.startSync('repository-id', 'MANUAL');

    expect(run.status).toBe('RUNNING');
    expect(repository.finishedRuns).toHaveLength(0);
    await vi.waitFor(() => expect(repository.finishedRuns[0]?.status).toBe('SUCCEEDED'));
  });

  it('saves new data and publishes GitSyncCompletedEvent on success', async () => {
    const repository = new FakeGitSyncRepository();
    const source = new FakeGitSource(changes);
    const { service, events } = makeService(repository, source);
    const published: GitSyncCompletedEvent[] = [];
    events.subscribe<GitSyncCompletedEvent>('git.sync.completed', (event) => published.push(event));

    const run = await service.syncRepository('repository-id', 'MANUAL');

    expect(run.status).toBe('SUCCEEDED');
    expect(repository.savedChanges).toEqual([{ repoId: 'repository-id', changes }]);
    expect(published).toHaveLength(1);
    expect(published[0]).toMatchObject({
      projectId: 'project-id',
      gitRepositoryId: 'repository-id',
      syncRunId: 'run-1',
    });
  });

  it('marks a rate-limited run failed without saving or publishing success', async () => {
    const repository = new FakeGitSyncRepository();
    const source = new FakeGitSource(changes, 'rate-limit');
    const { service, events } = makeService(repository, source);
    const published: GitSyncCompletedEvent[] = [];
    events.subscribe<GitSyncCompletedEvent>('git.sync.completed', (event) => published.push(event));

    const run = await service.syncRepository('repository-id', 'SCHEDULED');

    expect(run.status).toBe('FAILED');
    expect(run.error).toContain('rate limit');
    expect(repository.savedChanges).toEqual([]);
    expect(published).toEqual([]);
  });

  it('marks access lost and publishes RepoAccessLostEvent', async () => {
    const repository = new FakeGitSyncRepository();
    const source = new FakeGitSource(changes, 'access-lost');
    const { service, events } = makeService(repository, source);
    const published: RepoAccessLostEvent[] = [];
    events.subscribe<RepoAccessLostEvent>('git.repository.access-lost', (event) =>
      published.push(event),
    );

    const run = await service.syncRepository('repository-id', 'SCHEDULED');

    expect(run.status).toBe('FAILED');
    expect(run.error).toBe('access lost');
    expect(repository.accessLostRepositoryIds).toEqual(['repository-id']);
    expect(published).toHaveLength(1);
    expect(published[0]).toMatchObject({
      groupId: 'group-repository-id',
      gitRepositoryId: 'repository-id',
      leaderUserId: 'leader-id',
    });
  });

  it('starts at the previous successful sync minus seven days, clamped to Project start', async () => {
    const previousSync = new Date('2026-06-10T12:00:00Z');
    const regularRepository = new FakeGitSyncRepository();
    regularRepository.lastSync = previousSync;
    const regularSource = new FakeGitSource(changes);
    await makeService(regularRepository, regularSource).service.syncRepository(
      'repository-id',
      'SCHEDULED',
    );
    expect(regularSource.fetchRequests[0].window.since).toEqual(new Date('2026-06-03T12:00:00Z'));

    const clampedRepository = new FakeGitSyncRepository([
      target('clamped-repository-id', new Date('2026-06-08T00:00:00Z')),
    ]);
    clampedRepository.lastSync = previousSync;
    const clampedSource = new FakeGitSource(changes);
    await makeService(clampedRepository, clampedSource).service.syncRepository(
      'clamped-repository-id',
      'SCHEDULED',
    );
    expect(clampedSource.fetchRequests[0].window.since).toEqual(new Date('2026-06-07T17:00:00Z'));
    expect(clampedSource.fetchRequests[0].window.until).toEqual(
      new Date('2026-06-30T16:59:59.999Z'),
    );
  });

  it('continues syncing later repositories after one source failure', async () => {
    const repository = new FakeGitSyncRepository([target('first'), target('second')]);
    const source = new FakeGitSource(changes, 'rate-limit', 'first');
    const { service } = makeService(repository, source);

    await service.syncAll();

    expect(source.fetchRequests.map((request) => request.repo.gitRepositoryId)).toEqual([
      'first',
      'second',
    ]);
    expect(repository.savedChanges).toEqual([{ repoId: 'second', changes }]);
    expect(repository.finishedRuns.map((run) => run.status)).toEqual(['FAILED', 'SUCCEEDED']);
  });

  it('retries a failed repository on the next syncAll call', async () => {
    const repository = new FakeGitSyncRepository();
    const source = new FakeGitSource(changes, 'rate-limit');
    const { service } = makeService(repository, source);

    await service.syncAll();
    source.setFailure();
    await service.syncAll();

    expect(repository.finishedRuns.map((run) => run.status)).toEqual(['FAILED', 'SUCCEEDED']);
    expect(repository.savedChanges).toEqual([{ repoId: 'repository-id', changes }]);
  });
});
