import type { Role, User } from './auth';
import { mockUsers } from './admin.mock';
import { api } from './client';
import { withMissingApiMock } from './missingApi';

export type ManagedUser = User & { locked: boolean };
export type GrantableRole = Exclude<Role, 'ADMIN'>;

export const adminApi = {
  // MISS-API: using mock this time
  listUsers: (q: string, role: Role | '') => {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    if (role) params.set('role', role);
    const qs = params.toString();
    return withMissingApiMock(
      () => api<{ users: ManagedUser[] }>(`/admin/users${qs ? `?${qs}` : ''}`),
      () => ({ users: mockUsers(q, role) }),
    );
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
