// MISS-API: using mock this time: GET /admin/users is not built (spec/07-api.md UC03).
import type { Role } from './auth';
import type { ManagedUser } from './admin';

const USERS: ManagedUser[] = [
  {
    id: 'mock-1',
    name: 'Nguyễn Văn An',
    email: 'an.nv@mock.teamtrace.test',
    role: 'STUDENT',
    locked: false,
  },
  {
    id: 'mock-2',
    name: 'Trần Thị Bình',
    email: 'binh.tt@mock.teamtrace.test',
    role: 'STUDENT',
    locked: false,
  },
  {
    id: 'mock-3',
    name: 'Lê Minh Châu',
    email: 'chau.lm@mock.teamtrace.test',
    role: 'STUDENT',
    locked: true,
  },
  {
    id: 'mock-4',
    name: 'Phạm Quốc Dũng',
    email: 'dung.pq@mock.teamtrace.test',
    role: 'STUDENT',
    locked: false,
  },
  {
    id: 'mock-5',
    name: 'Hoàng Thu Hà',
    email: 'ha.ht@mock.teamtrace.test',
    role: 'STUDENT',
    locked: false,
  },
  {
    id: 'mock-6',
    name: 'TS. Đặng Văn Khánh',
    email: 'khanh.dv@mock.teamtrace.test',
    role: 'INSTRUCTOR',
    locked: false,
  },
  {
    id: 'mock-7',
    name: 'ThS. Vũ Thị Lan',
    email: 'lan.vt@mock.teamtrace.test',
    role: 'INSTRUCTOR',
    locked: false,
  },
  {
    id: 'mock-8',
    name: 'Quản trị viên',
    email: 'admin@mock.teamtrace.test',
    role: 'ADMIN',
    locked: false,
  },
];

export function mockUsers(q: string, role: Role | ''): ManagedUser[] {
  const needle = q.trim().toLowerCase();
  return USERS.filter(
    (u) =>
      (!role || u.role === role) &&
      (!needle || u.name.toLowerCase().includes(needle) || u.email.toLowerCase().includes(needle)),
  );
}
