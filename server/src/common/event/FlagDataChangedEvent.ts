import type { DomainEvent } from './DomainEvent.js';

// BR-21: a confirmed flag whose Contribution Score moved by 0.2 or more since the decision.
export class FlagDataChangedEvent implements DomainEvent {
  readonly type = 'analysis.flag.data-changed';

  constructor(
    readonly projectId: string,
    readonly changedFlags: number,
    readonly instructorUserIds: string[],
  ) {}
}
