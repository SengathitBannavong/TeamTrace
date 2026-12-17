import { AppError } from '../../../common/http/errors.js';
import type {
  INotificationRepository,
  Notification,
} from '../repository/NotificationRepository.js';

export interface INotificationService {
  list(
    userId: string,
    unreadOnly: boolean,
  ): Promise<{ notifications: Notification[]; unreadCount: number }>;
  markRead(id: string, userId: string): Promise<Notification>;
}

export class NotificationService implements INotificationService {
  constructor(private readonly notifications: INotificationRepository) {}

  async list(userId: string, unreadOnly: boolean) {
    const [notifications, unreadCount] = await Promise.all([
      this.notifications.listForUser(userId, unreadOnly),
      this.notifications.countUnread(userId),
    ]);
    return { notifications, unreadCount };
  }

  async markRead(id: string, userId: string): Promise<Notification> {
    const notification = await this.notifications.markRead(id, userId);
    if (!notification) throw new AppError('NOT_FOUND', 'Notification not found');
    return notification;
  }
}
