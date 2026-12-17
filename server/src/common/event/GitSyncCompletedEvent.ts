import type { DomainEvent } from './DomainEvent.js';

export class GitSyncCompletedEvent implements DomainEvent {
  readonly type = 'git.sync.completed';

  constructor(
    readonly projectId: string,
    readonly gitRepositoryId: string,
    readonly syncRunId: string,
  ) {}
}
