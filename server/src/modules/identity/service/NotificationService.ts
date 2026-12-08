import type { Notification, NotificationType } from '../domain/Notification.js';
import type { INotificationRepository } from '../repository/NotificationRepository.js';

// spec/05-design.md → SS1 Identity & Notification
export interface INotificationService {
  notify(userId: string, type: NotificationType, content: string, link?: string): Promise<void>;
  listUnread(userId: string): Promise<Notification[]>;
  markRead(notificationId: string, userId: string): Promise<void>;
}

const MAX_CONTENT_LENGTH = 500;

export class NotificationService implements INotificationService {
  constructor(private readonly notifications: INotificationRepository) {}

  async notify(
    userId: string,
    type: NotificationType,
    content: string,
    link?: string,
  ): Promise<void> {
    const trimmed = content.trim().slice(0, MAX_CONTENT_LENGTH);
    await this.notifications.create({
      userId,
      type,
      content: trimmed,
      link: link ?? null,
    });
  }

  async listUnread(userId: string): Promise<Notification[]> {
    return this.notifications.listUnread(userId);
  }

  async markRead(notificationId: string, userId: string): Promise<void> {
    await this.notifications.markRead(notificationId, userId);
  }
}
