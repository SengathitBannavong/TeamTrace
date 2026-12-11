import { beforeEach, describe, expect, it } from 'vitest';
import { EventBus } from '../../common/event/EventBus.js';
import type { NewNotification, Notification } from './domain/Notification.js';
import type { INotificationRepository } from './repository/NotificationRepository.js';
import {
  registerNotificationListeners,
  type TaskAssignedNotificationEvent,
  type TaskReassignedNotificationEvent,
} from './service/NotificationListener.js';
import { NotificationService } from './service/NotificationService.js';

class InMemoryNotificationRepository implements INotificationRepository {
  readonly rows: Notification[] = [];

  async create(input: NewNotification): Promise<Notification> {
    const row: Notification = {
      id: crypto.randomUUID(),
      userId: input.userId,
      type: input.type,
      content: input.content,
      link: input.link,
      isRead: false,
      createdAt: new Date(),
    };
    this.rows.push(row);
    return row;
  }

  async listUnread(userId: string): Promise<Notification[]> {
    return this.rows.filter((r) => r.userId === userId && !r.isRead);
  }

  async markRead(notificationId: string, userId: string): Promise<boolean> {
    const row = this.rows.find((r) => r.id === notificationId && r.userId === userId);
    if (!row) return false;
    row.isRead = true;
    return true;
  }
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('NotificationListener for Task events', () => {
  let events: EventBus;
  let repo: InMemoryNotificationRepository;

  beforeEach(() => {
    events = new EventBus();
    repo = new InMemoryNotificationRepository();
    registerNotificationListeners(events, new NotificationService(repo));
  });

  it('notifies the assignee when a Task is created (US-15)', async () => {
    const event: TaskAssignedNotificationEvent = {
      type: 'task.assigned',
      taskId: 't1',
      groupId: 'g1',
      title: 'Viết API',
      assigneeUserId: 'u1',
    };
    events.publish(event);
    await flush();

    expect(repo.rows).toHaveLength(1);
    expect(repo.rows[0]).toMatchObject({
      userId: 'u1',
      type: 'TASK_ASSIGNED',
      content: 'Bạn đã được giao nhiệm vụ "Viết API".',
      link: '/groups/g1/tasks',
    });
  });

  it('notifies both previous and new assignees when a Task is reassigned (US-16)', async () => {
    const event: TaskReassignedNotificationEvent = {
      type: 'task.reassigned',
      taskId: 't1',
      groupId: 'g1',
      title: 'Viết API',
      previousAssigneeUserId: 'u1',
      newAssigneeUserId: 'u2',
    };
    events.publish(event);
    await flush();

    expect(repo.rows).toHaveLength(2);
    expect(repo.rows[0]).toMatchObject({
      userId: 'u1',
      type: 'TASK_REASSIGNED',
      content: 'Bạn đã được gỡ khỏi vai trò người thực hiện nhiệm vụ "Viết API".',
      link: '/groups/g1/tasks',
    });
    expect(repo.rows[1]).toMatchObject({
      userId: 'u2',
      type: 'TASK_ASSIGNED',
      content: 'Bạn đã được giao nhiệm vụ "Viết API".',
      link: '/groups/g1/tasks',
    });
  });

  it('skips previous assignee notification when there was no previous assignee', async () => {
    const event: TaskReassignedNotificationEvent = {
      type: 'task.reassigned',
      taskId: 't1',
      groupId: 'g1',
      title: 'Viết API',
      previousAssigneeUserId: null,
      newAssigneeUserId: 'u2',
    };
    events.publish(event);
    await flush();

    expect(repo.rows).toHaveLength(1);
    expect(repo.rows[0].userId).toBe('u2');
  });
});
