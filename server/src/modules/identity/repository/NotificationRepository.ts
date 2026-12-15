import type { PrismaClient } from '../../../generated/prisma/client.js';

export interface INotificationRepository {
  createForUsers(userIds: string[], content: string, link: string): Promise<void>;
}

export class PrismaNotificationRepository implements INotificationRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async createForUsers(userIds: string[], content: string, link: string): Promise<void> {
    if (userIds.length === 0) return;
    await this.prisma.notification.createMany({
      data: userIds.map((user_id) => ({
        user_id,
        type: 'INSTRUCTOR_FEEDBACK',
        content,
        link,
      })),
    });
  }
}
