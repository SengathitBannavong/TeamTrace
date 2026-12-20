import type { DomainEvent } from './DomainEvent.js';

export class JoinRequestCreatedEvent implements DomainEvent {
  readonly type = 'group.join-request.created';

  constructor(
    readonly projectId: string,
    readonly groupName: string,
    readonly studentName: string,
    readonly leaderUserId: string,
  ) {}
}
