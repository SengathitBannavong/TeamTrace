import type { DomainEvent } from '../../../common/event/DomainEvent.js';
import type { EventBus } from '../../../common/event/EventBus.js';
import type { INotificationService } from './NotificationService.js';

export type TaskAssignedNotificationEvent = DomainEvent & {
  type: 'task.assigned';
  taskId: string;
  groupId: string;
  title: string;
  assigneeUserId: string;
};

export type TaskReassignedNotificationEvent = DomainEvent & {
  type: 'task.reassigned';
  taskId: string;
  groupId: string;
  title: string;
  previousAssigneeUserId: string | null;
  newAssigneeUserId: string;
};

const taskLink = (groupId: string) => `/groups/${groupId}/tasks`;

export function registerNotificationListeners(
  events: Pick<EventBus, 'subscribe'>,
  notifications: INotificationService,
): void {
  events.subscribe<TaskAssignedNotificationEvent>('task.assigned', async (event) => {
    await notifications.notify(
      event.assigneeUserId,
      'TASK_ASSIGNED',
      `Bạn đã được giao nhiệm vụ "${event.title}".`,
      taskLink(event.groupId),
    );
  });

  // US-16 AC2: notify both the previous assignee and the new assignee when reassigned.
  events.subscribe<TaskReassignedNotificationEvent>('task.reassigned', async (event) => {
    const link = taskLink(event.groupId);
    if (event.previousAssigneeUserId && event.previousAssigneeUserId !== event.newAssigneeUserId) {
      await notifications.notify(
        event.previousAssigneeUserId,
        'TASK_REASSIGNED',
        `Bạn đã được gỡ khỏi vai trò người thực hiện nhiệm vụ "${event.title}".`,
        link,
      );
    }
    await notifications.notify(
      event.newAssigneeUserId,
      'TASK_ASSIGNED',
      `Bạn đã được giao nhiệm vụ "${event.title}".`,
      link,
    );
  });
}
