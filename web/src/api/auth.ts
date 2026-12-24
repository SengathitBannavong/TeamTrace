import { api } from './client';

export type Role = 'STUDENT' | 'INSTRUCTOR' | 'ADMIN';
export type User = {
  id: string;
  name: string;
  email: string;
  role: Role;
  // MSSV
  studentCode?: string | null;
};

export const authApi = {
  register: (name: string, email: string, password: string, studentCode: string | null) =>
    api<{ user: User }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ name, email, password, studentCode }),
    }),
  login: (email: string, password: string) =>
    api<{ user: User }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),
  logout: () => api<void>('/auth/logout', { method: 'POST' }),
  me: () => api<{ user: User }>('/auth/me'),
};
