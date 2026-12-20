import { ApiError } from '@/api/client';
import type { JoinRequestListItem, ProjectGroup } from '@/api/groups';

export function findMyGroup(groups: ProjectGroup[], userId: string): ProjectGroup | undefined {
  return groups.find((group) => group.members.some((member) => member.userId === userId));
}

export function pendingRequests(items: JoinRequestListItem[]): JoinRequestListItem[] {
  return items.filter((item) => item.status === 'PENDING');
}

export function canLeave(group: ProjectGroup, userId: string, groupingLocked: boolean): boolean {
  return !groupingLocked && group.leaderId !== userId;
}

export function explainGroupError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.';
    return err.message;
  }
  return 'Không thể kết nối máy chủ. Hãy kiểm tra mạng và thử lại.';
}
