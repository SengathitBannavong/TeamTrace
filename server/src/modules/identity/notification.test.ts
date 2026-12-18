import cookieParser from 'cookie-parser';
import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { EventBus } from '../../common/event/EventBus.js';
import { TaskCommentCreatedEvent } from '../../common/event/TaskCommentCreatedEvent.js';
import { SESSION_COOKIE } from '../../common/http/AuthMiddleware.js';
import { AppError, errorHandler } from '../../common/http/errors.js';
import { notificationRouter } from './controller/NotificationController.js';
import type { INotificationRepository, Notification } from './repository/NotificationRepository.js';
import type { IAuthService, User } from './service/AuthService.js';
import { NotificationListener } from './service/NotificationListener.js';
import { NotificationService } from './service/NotificationService.js';

const alice = '00000000-0000-4000-8000-000000000001';
const bob = '00000000-0000-4000-8000-000000000002';
const n1 = '00000000-0000-4000-8000-0000000000a1';
const n2 = '00000000-0000-4000-8000-0000000000a2';
const n3 = '00000000-0000-4000-8000-0000000000a3';

class InMemoryNotifications implements INotificationRepository {
  readonly created: { userIds: string[]; type: string; content: string; link: string }[] = [];
  rows: (Notification & { userId: string })[] = [
    row(n1, alice, false, '2026-12-01T10:00:00Z'),
    row(n2, alice, true, '2026-12-02T10:00:00Z'),
    row(n3, bob, false, '2026-12-03T10:00:00Z'),
  ];

  async createForUsers(
    userIds: string[],
    type: string,
    content: string,
    link: string,
  ): Promise<void> {
    this.created.push({ userIds, type, content, link });
  }

  async listForUser(userId: string, unreadOnly: boolean): Promise<Notification[]> {
    return this.rows
      .filter((r) => r.userId === userId && (!unreadOnly || !r.isRead))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .map(({ userId: _owner, ...notification }) => notification);
  }

  async countUnread(userId: string): Promise<number> {
    return this.rows.filter((r) => r.userId === userId && !r.isRead).length;
  }

  async markRead(id: string, userId: string): Promise<Notification | null> {
    const found = this.rows.find((r) => r.id === id && r.userId === userId);
    if (found) found.isRead = true;
    return found ?? null;
  }
}

function row(id: string, userId: string, isRead: boolean, at: string) {
  return {
    id,
    userId,
    type: 'INSTRUCTOR_FEEDBACK',
    content: 'Bạn có nhận xét mới từ giảng viên.',
    link: '/student/feedback',
    isRead,
    createdAt: new Date(at),
  };
}

function setup() {
  const accounts = new Map<string, User>(
    [alice, bob].map((id) => [id, { id, name: id, email: `${id}@t.test`, role: 'STUDENT' }]),
  );
  const auth: Pick<IAuthService, 'verifyToken'> = {
    async verifyToken(token) {
      const account = accounts.get(token);
      if (!account) throw new AppError('UNAUTHENTICATED', 'Not signed in');
      return account;
    },
  };
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use(
    '/api/v1',
    notificationRouter(new NotificationService(new InMemoryNotifications()), auth),
  );
  app.use(errorHandler);
  return app;
}

const as = (id: string) => `${SESSION_COOKIE}=${id}`;

describe('Notifications', () => {
  it('creates a Task comment notification with a Task destination', async () => {
    const notifications = new InMemoryNotifications();
    const events = new EventBus();
    new NotificationListener(notifications).subscribe(events);
    await events.publishAsync(
      new TaskCommentCreatedEvent(
        'task-1',
        'group-1',
        'Task title',
        alice,
        'Mai Member',
        'Comment preview',
        [bob],
      ),
    );

    expect(notifications.created).toEqual([
      {
        userIds: [bob],
        type: 'TASK_COMMENT',
        content: 'Mai Member đã bình luận trong Task "Task title": Comment preview',
        link: '/groups/group-1/tasks?taskId=task-1',
      },
    ]);
  });

  it('lists only the caller own notifications, newest first, with the unread count', async () => {
    const res = await request(setup()).get('/api/v1/notifications').set('Cookie', as(alice));
    expect(res.status).toBe(200);
    expect(res.body.notifications.map((n: { id: string }) => n.id)).toEqual([n2, n1]);
    expect(res.body.notifications[0]).toEqual({
      id: n2,
      type: 'INSTRUCTOR_FEEDBACK',
      content: 'Bạn có nhận xét mới từ giảng viên.',
      link: '/student/feedback',
      isRead: true,
      createdAt: '2026-12-02T10:00:00.000Z',
    });
    expect(res.body.unreadCount).toBe(1);
  });

  it('filters unread only', async () => {
    const res = await request(setup())
      .get('/api/v1/notifications?unread=true')
      .set('Cookie', as(alice));
    expect(res.body.notifications.map((n: { id: string }) => n.id)).toEqual([n1]);
  });

  it('marks the owner notification read and lowers the unread count', async () => {
    const app = setup();
    const res = await request(app)
      .patch(`/api/v1/notifications/${n1}/read`)
      .set('Cookie', as(alice));
    expect(res.status).toBe(200);
    expect(res.body.notification).toMatchObject({ id: n1, isRead: true });
    const list = await request(app).get('/api/v1/notifications').set('Cookie', as(alice));
    expect(list.body.unreadCount).toBe(0);
  });

  it("answers 404 for another user's notification and 400 for a bad id", async () => {
    const app = setup();
    const other = await request(app)
      .patch(`/api/v1/notifications/${n3}/read`)
      .set('Cookie', as(alice));
    expect(other.status).toBe(404);
    const bad = await request(app)
      .patch('/api/v1/notifications/nope/read')
      .set('Cookie', as(alice));
    expect(bad.status).toBe(400);
  });

  it('answers 401 without a session', async () => {
    const app = setup();
    expect((await request(app).get('/api/v1/notifications')).status).toBe(401);
    expect((await request(app).patch(`/api/v1/notifications/${n1}/read`)).status).toBe(401);
  });
});
