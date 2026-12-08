import type { Role } from '@/api/auth';

const HOME: Record<Role, string> = {
  STUDENT: '/student',
  INSTRUCTOR: '/instructor',
  ADMIN: '/admin',
};

export const homeFor = (role: Role): string => HOME[role];

export const ROLE_LABEL: Record<Role, string> = {
  STUDENT: 'Sinh viên',
  INSTRUCTOR: 'Giảng viên',
  ADMIN: 'Quản trị viên',
};

// The page the user was sent away from is reopened only if it is inside this role's own section,
// so a shared link cannot send a Student to an Admin page or off the site.
export function afterLoginPath(role: Role, from: string | undefined): string {
  const home = homeFor(role);
  return from === home || from?.startsWith(`${home}/`) ? from : home;
}
