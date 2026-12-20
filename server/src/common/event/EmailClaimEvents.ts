import type { DomainEvent } from './DomainEvent.js';

// BR-12: the Group Leader decides, or the Instructors when the claimant is the Group Leader.
export class EmailClaimedEvent implements DomainEvent {
  readonly type = 'git.email-claim.created';

  constructor(
    readonly groupId: string,
    readonly email: string,
    readonly claimantName: string,
    readonly deciderUserIds: string[],
  ) {}
}

export class EmailClaimDecidedEvent implements DomainEvent {
  readonly type = 'git.email-claim.decided';

  constructor(
    readonly groupId: string,
    readonly email: string,
    readonly claimantUserId: string,
    readonly decision: 'APPROVED' | 'REJECTED',
  ) {}
}
