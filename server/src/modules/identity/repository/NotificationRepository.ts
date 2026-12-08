import type { PrismaClient } from '../../../common/persistence/prisma.js';
import type { NewNotification, Notification, NotificationType } from '../domain/Notification.js';

export interface INotificationRepository {
  create(input: NewNotification): Promise<Notification>;
  listUnread(userId: string): Promise<Notification[]>;
  markRead(notificationId: string, userId: string): Promise<boolean>;
}

const toNotification = (row: {
  id: string;
  user_id: string;
  type: string;
  content: string;
  link: string | null;
  is_read: boolean;
  created_at: Date;
}): Notification => ({
  id: row.id,
  userId: row.user_id,
  type: row.type as NotificationType,
  content: row.content,
  link: row.link,
  isRead: row.is_read,
  createdAt: row.created_at,
});

export class PrismaNotificationRepository implements INotificationRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(input: NewNotification): Promise<Notification> {
    const row = await this.prisma.notification.create({
      data: {
        user_id: input.userId,
        type: input.type,
        content: input.content,
        link: input.link,
      },
    });
    return toNotification(row);
  }

  async listUnread(userId: string): Promise<Notification[]> {
    const rows = await this.prisma.notification.findMany({
      where: { user_id: userId, is_read: false },
      orderBy: { created_at: 'desc' },
    });
    return rows.map(toNotification);
  }

  async markRead(notificationId: string, userId: string): Promise<boolean> {
    const res = await this.prisma.notification.updateMany({
      where: { id: notificationId, user_id: userId },
      data: { is_read: true },
    });
    return res.count > 0;
  }
}
