import type { DomainEvent } from './DomainEvent.js';

export class ExplanationRequestedEvent implements DomainEvent {
  readonly type = 'analysis.explanation.requested';

  constructor(
    readonly flagId: string,
    readonly studentUserId: string,
  ) {}
}
