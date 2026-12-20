import type { DomainEvent } from './DomainEvent.js';

export class JoinRequestDecidedEvent implements DomainEvent {
  readonly type = 'group.join-request.decided';

  constructor(
    readonly projectId: string,
    readonly groupName: string,
    readonly studentUserId: string,
    readonly decision: 'APPROVED' | 'REJECTED',
  ) {}
}
