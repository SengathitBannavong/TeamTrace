import { ApiError } from '@/api/client';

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
