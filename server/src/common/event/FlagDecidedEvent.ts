import type { DomainEvent } from './DomainEvent.js';

export class FlagDecidedEvent implements DomainEvent {
  readonly type = 'analysis.flag.decided';

  constructor(
    readonly flagId: string,
    readonly decision: 'CONFIRMED' | 'REJECTED',
    readonly studentUserId: string,
  ) {}
}
