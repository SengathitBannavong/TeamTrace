import type { Role, User } from './auth';
import { api } from './client';

export type ManagedUser = User & { locked: boolean };
export type GrantableRole = Exclude<Role, 'ADMIN'>;

export const adminApi = {
  // GET /admin/users is not built on the server yet (UC03); the response shape is assumed.
  listUsers: (q: string, role: Role | '') => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (role) params.set('role', role);
    const qs = params.toString();
    return api<{ users: ManagedUser[] }>(`/admin/users${qs ? `?${qs}` : ''}`);
  },
  setRole: (userId: string, role: GrantableRole) =>
    api<{ user: User }>(`/admin/users/${userId}/role`, {
      method: 'PATCH',
      body: JSON.stringify({ role }),
    }),
  setLocked: (userId: string, locked: boolean) =>
    api<{ user: ManagedUser }>(`/admin/users/${userId}/lock`, {
      method: 'PATCH',
      body: JSON.stringify({ locked }),
    }),
};
