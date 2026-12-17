import { api } from './client';

export type Notification = {
  id: string;
  type: string;
  content: string;
  link: string | null;
  isRead: boolean;
  createdAt: string;
};

export const notificationsApi = {
  list: () => api<{ notifications: Notification[]; unreadCount: number }>('/notifications'),
  markRead: (id: string) =>
    api<{ notification: Notification }>(`/notifications/${id}/read`, { method: 'PATCH' }),
};
