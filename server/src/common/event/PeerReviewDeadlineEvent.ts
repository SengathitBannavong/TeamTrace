import type { DomainEvent } from './DomainEvent.js';

// UC29: a round was opened or its deadline moved; only Students who still have to submit are told.
export class PeerReviewDeadlineEvent implements DomainEvent {
  readonly type = 'peer-review.deadline';

  constructor(
    readonly change: 'OPENED' | 'MOVED',
    readonly projectName: string,
    readonly closesAt: Date,
    readonly studentUserIds: string[],
  ) {}
}
