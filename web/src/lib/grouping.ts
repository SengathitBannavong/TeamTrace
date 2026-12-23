import { ApiError } from '@/api/client';
import type { ProjectGroup, UngroupedStudent } from '@/api/groups';

export function moveTargets<G extends { id: string }>(groups: G[], currentGroupId: string): G[] {
  return groups.filter((group) => group.id !== currentGroupId);
}

const STATUS_MESSAGES: Record<number, string> = {
  403: 'Bạn không có quyền thao tác trên Project này.',
  404: 'Không tìm thấy Project, Group hoặc Student.',
  409: 'Thao tác xung đột với trạng thái hiện tại của Project.',
};

export function groupingErrorMessage(err: unknown, fallback: string): string {
  if (!(err instanceof ApiError)) return fallback;
  return err.message || STATUS_MESSAGES[err.status] || fallback;
}

export type ProjectStudent = {
  userId: string;
  name: string;
  studentCode?: string | null;
  // null: in the Project but in no Group.
  group: { id: string; name: string } | null;
  isLeader: boolean;
  memberId?: string;
};

// Students without a Group come first: they are the ones waiting for a place.
export function projectStudents(
  groups: ProjectGroup[],
  ungrouped: UngroupedStudent[],
): ProjectStudent[] {
  return [
    ...ungrouped.map((s) => ({ ...s, group: null, isLeader: false })),
    ...groups.flatMap(({ id, name, members }) =>
      members.map((m) => ({ ...m, group: { id, name } })),
    ),
  ];
}

/** For places that hold text only: a select option, a list joined by commas. */
export const nameWithCode = ({
  name,
  studentCode,
}: Pick<ProjectStudent, 'name' | 'studentCode'>) =>
  studentCode ? `${name} (${studentCode})` : name;

const plain = (text: string) =>
  text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('đ', 'd').trim();

// By name ("dang" finds "Đặng") or by MSSV.
export const matchesStudent = (
  { name, studentCode }: Pick<ProjectStudent, 'name' | 'studentCode'>,
  query: string,
) => plain(name).includes(plain(query)) || plain(studentCode ?? '').includes(plain(query));
