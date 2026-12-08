import type { User } from './auth';
import { api } from './client';

export const userApi = {
  updateProfile: (name: string) =>
    api<{ user: User }>('/me', { method: 'PATCH', body: JSON.stringify({ name }) }),
  changePassword: (currentPassword: string, newPassword: string) =>
    api<void>('/me/password', {
      method: 'PUT',
      body: JSON.stringify({ currentPassword, newPassword }),
    }),
};
