import type { DomainEvent } from '../../../common/event/DomainEvent.js';

export class TaskAssignedEvent implements DomainEvent {
  readonly type = 'task.assigned';

  constructor(
    readonly taskId: string,
    readonly groupId: string,
    readonly title: string,
    readonly assigneeUserId: string,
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
