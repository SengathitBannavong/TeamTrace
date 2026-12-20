import type { DomainEvent } from './DomainEvent.js';

export class RepoAccessLostEvent implements DomainEvent {
  readonly type = 'git.repository.access-lost';

  constructor(
    readonly groupId: string,
    readonly gitRepositoryId: string,
    readonly repositoryName: string,
    readonly leaderUserId: string | null,
  ) {}
}
