import type { DomainEvent, EventBus } from '../../../common/event/EventBus.js';
import type { INotificationService } from './NotificationService.js';

export type TaskAssignedNotificationEvent = DomainEvent & {
  type: 'TaskAssigned';
  taskId: string;
  taskTitle: string;
  groupId: string;
  groupName: string;
  projectName: string;
  assigneeUserId: string;
  deadline: Date;
};

export function registerNotificationListeners(
  events: EventBus,
  notifications: INotificationService,
): void {
  events.subscribe<TaskAssignedNotificationEvent>('TaskAssigned', async (event) => {
    const deadlineText = event.deadline.toISOString().slice(0, 10);
    const content = `Bạn được giao nhiệm vụ "${event.taskTitle}" (${event.projectName} · ${event.groupName}, vai trò: Thành viên thực hiện, hạn: ${deadlineText}).`;
    await notifications.notify(
      event.assigneeUserId,
      'TASK_ASSIGNED',
      content,
      `/student/groups/${event.groupId}/tasks`,
    );
  });
}
