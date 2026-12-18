import type { DomainEvent } from './DomainEvent.js';

export class ExplanationSubmittedEvent implements DomainEvent {
  readonly type = 'analysis.explanation.submitted';

  constructor(
    readonly flagId: string,
    readonly projectId: string,
    readonly studentName: string,
    readonly instructorUserIds: string[],
  ) {}
}
