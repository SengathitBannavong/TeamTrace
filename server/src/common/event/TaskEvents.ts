import type { DomainEvent } from './DomainEvent.js';

export class TaskAssignedEvent implements DomainEvent {
  readonly type = 'task.assigned';

  constructor(
    readonly taskId: string,
    readonly groupId: string,
    readonly title: string,
    readonly assigneeUserId: string,
    readonly actorUserId: string,
  ) {}
}

export class TaskSubmittedEvent implements DomainEvent {
  readonly type = 'task.submitted';

  constructor(
    readonly taskId: string,
    readonly groupId: string,
    readonly title: string,
    readonly assigneeUserId: string,
    readonly confirmerUserIds: string[],
  ) {}
}

export class TaskReturnedEvent implements DomainEvent {
  readonly type = 'task.returned';

  constructor(
    readonly taskId: string,
    readonly groupId: string,
    readonly title: string,
    readonly assigneeUserId: string,
    readonly reason: string,
  ) {}
}

// US-16 AC2: both the previous and the new assignee are told.
export class TaskReassignedEvent implements DomainEvent {
  readonly type = 'task.reassigned';

  constructor(
    readonly taskId: string,
    readonly groupId: string,
    readonly title: string,
    readonly previousAssigneeUserId: string | null,
    readonly newAssigneeUserId: string,
    readonly actorUserId: string,
  ) {}
}
