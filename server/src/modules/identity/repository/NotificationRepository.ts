import type { PrismaClient } from '../../../generated/prisma/client.js';

export type Notification = {
  id: string;
  type: string;
  content: string;
  link: string | null;
  isRead: boolean;
  createdAt: Date;
};

export interface INotificationRepository {
  createForUsers(userIds: string[], type: string, content: string, link: string): Promise<void>;
  listForUser(userId: string, unreadOnly: boolean): Promise<Notification[]>;
  countUnread(userId: string): Promise<number>;
  /** Marks the user's own notification read; null when it is not theirs or does not exist. */
  markRead(id: string, userId: string): Promise<Notification | null>;
}

const toNotification = (row: {
  id: string;
  type: string;
  content: string;
  link: string | null;
  is_read: boolean;
  created_at: Date;
}): Notification => ({
  id: row.id,
  type: row.type,
  content: row.content,
  link: row.link,
  isRead: row.is_read,
  createdAt: row.created_at,
});

export class PrismaNotificationRepository implements INotificationRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async createForUsers(
    userIds: string[],
    type: string,
    content: string,
    link: string,
  ): Promise<void> {
    if (userIds.length === 0) return;
    await this.prisma.notification.createMany({
      data: userIds.map((user_id) => ({ user_id, type, content, link })),
    });
  }

  async listForUser(userId: string, unreadOnly: boolean): Promise<Notification[]> {
    const rows = await this.prisma.notification.findMany({
      where: { user_id: userId, ...(unreadOnly ? { is_read: false } : {}) },
      orderBy: { created_at: 'desc' },
      take: 50,
    });
    return rows.map(toNotification);
  }

  countUnread(userId: string): Promise<number> {
    return this.prisma.notification.count({ where: { user_id: userId, is_read: false } });
  }

  async markRead(id: string, userId: string): Promise<Notification | null> {
    const { count } = await this.prisma.notification.updateMany({
      where: { id, user_id: userId },
      data: { is_read: true },
    });
    if (count === 0) return null;
    const row = await this.prisma.notification.findUnique({ where: { id } });
    return row ? toNotification(row) : null;
  }
}
