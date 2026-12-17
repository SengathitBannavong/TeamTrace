import type { DomainEvent } from './DomainEvent.js';

export class FlagRaisedEvent implements DomainEvent {
  readonly type = 'analysis.flag.raised';

  constructor(
    readonly projectId: string,
    readonly newFlags: number,
    readonly instructorUserIds: string[],
  ) {}
}
