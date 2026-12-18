import { ApiError } from '@/api/client';
import type { JoinRequest, ProjectGroup } from '@/api/groups';

export function findMyGroup(groups: ProjectGroup[], userId: string): ProjectGroup | undefined {
  return groups.find((group) => group.members.some((member) => member.userId === userId));
}

// The server's catch-all 404 says "Route not found"; a real missing Project or Group has another message.
export function isRouteMissing(err: unknown): boolean {
  return err instanceof ApiError && err.status === 404 && /route not found/i.test(err.message);
}

export function pendingRequests(items: JoinRequest[]): JoinRequest[] {
  return items.filter((item) => item.status === 'PENDING');
}

export function canLeave(group: ProjectGroup, userId: string, groupingLocked: boolean): boolean {
  return !groupingLocked && group.leaderId !== userId;
}

export function shortId(id: string): string {
  return id.slice(0, 8);
}

export function explainGroupError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.status === 401) return 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại.';
    return err.message;
  }
  return 'Không thể kết nối máy chủ. Hãy kiểm tra mạng và thử lại.';
}
