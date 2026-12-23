import type { User } from './auth';
import { api } from './client';

export const userApi = {
  // An empty studentCode clears it; leaving it out keeps it.
  updateProfile: (name: string, studentCode?: string) =>
    api<{ user: User }>('/me', { method: 'PATCH', body: JSON.stringify({ name, studentCode }) }),
  changePassword: (currentPassword: string, newPassword: string) =>
    api<void>('/me/password', {
      method: 'PUT',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
};
