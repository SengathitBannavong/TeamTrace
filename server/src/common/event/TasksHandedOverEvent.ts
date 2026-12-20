import type { DomainEvent } from './DomainEvent.js';

// BR-32: a Student left the Group and their unfinished Tasks went to the Group Leader.
export class TasksHandedOverEvent implements DomainEvent {
  readonly type = 'group.tasks.handed-over';

  constructor(
    readonly groupId: string,
    readonly leaderUserId: string,
    readonly studentName: string,
    readonly taskCount: number,
  ) {}
}
