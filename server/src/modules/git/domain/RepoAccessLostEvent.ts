import type { DomainEvent } from '../../../common/event/DomainEvent.js';

export class RepoAccessLostEvent implements DomainEvent {
  readonly type = 'git.repository.access-lost';

  constructor(
    readonly groupId: string,
    readonly gitRepositoryId: string,
  ) {}
}
