// MISS-API: using mock this time: GET /projects/:projectId/groups is not built (spec/07-api.md UC06).
import type { ProjectGroup } from './groups';

// The signed-in Student is left out on purpose, so creating a real Group still works in dev.
export function mockProjectGroups(projectId: string): { groups: ProjectGroup[] } {
  const id = (n: number) => `mock-${projectId}-${n}`;
  return {
    groups: [
      {
        id: id(1),
        name: 'Nhóm 1 - Quản lý thư viện',
        leaderId: id(10),
        members: [
          { userId: id(10), name: 'Ngô Thị Mai', isLeader: true },
          { userId: id(11), name: 'Nguyễn Văn An', isLeader: false },
          { userId: id(12), name: 'Trần Thị Bích', isLeader: false },
        ],
      },
      {
        id: id(2),
        name: 'Nhóm 2 - Đặt lịch khám',
        leaderId: id(21),
        members: [
          { userId: id(21), name: 'Lê Hoàng Nam', isLeader: true },
          { userId: id(22), name: 'Phạm Thu Hà', isLeader: false },
        ],
      },
      {
        id: id(3),
        name: 'Nhóm 3 - Bán hàng trực tuyến',
        leaderId: id(31),
        members: [
          { userId: id(31), name: 'Đỗ Minh Quân', isLeader: true },
          { userId: id(32), name: 'Vũ Ngọc Lan', isLeader: false },
          { userId: id(33), name: 'Hoàng Đức Trung', isLeader: false },
          { userId: id(34), name: 'Bùi Thanh Tâm', isLeader: false },
        ],
      },
    ],
  };
}
