import type { DomainEvent } from './DomainEvent.js';

export class TaskCommentCreatedEvent implements DomainEvent {
  readonly type = 'task.comment.created';

  constructor(
    readonly taskId: string,
    readonly groupId: string,
    readonly taskTitle: string,
    readonly authorUserId: string,
    readonly authorName: string,
    readonly preview: string,
    readonly recipientUserIds: string[],
  ) {}
}
