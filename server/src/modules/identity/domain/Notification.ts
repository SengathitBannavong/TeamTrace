export type NotificationType = 'TASK_ASSIGNED' | 'TASK_REASSIGNED';

export type Notification = {
  id: string;
  userId: string;
  type: NotificationType;
  content: string;
  link: string | null;
  isRead: boolean;
  createdAt: Date;
};

export type NewNotification = {
  userId: string;
  type: NotificationType;
  content: string;
  link: string | null;
};
