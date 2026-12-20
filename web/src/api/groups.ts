import { api } from './client';
import { mockProjectGroups } from './groups.mock';
import { withMissingApiMock } from './missingApi';

export type GroupMember = { userId: string; name: string; isLeader: boolean };

export type ProjectGroup = {
  id: string;
  name: string;
  leaderId: string;
  members: GroupMember[];
};

export type CreatedGroup = { id: string; projectId: string; name: string; leaderId: string };

export type JoinRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export type JoinRequest = {
  id: string;
  groupId: string;
  userId: string;
  status: JoinRequestStatus;
  decidedBy: string | null;
  decidedAt: string | null;
  createdAt: string;
};

// Only the list carries the name: it is what the Group Leader decides on.
export type JoinRequestListItem = JoinRequest & { userName: string };

export const groupApi = {
  list: (projectId: string) =>
    // MISS-API: using mock this time
    withMissingApiMock(
      () => api<{ groups: ProjectGroup[] }>(`/projects/${projectId}/groups`),
      () => mockProjectGroups(projectId),
    ),
  create: (projectId: string, name: string) =>
    api<{ group: CreatedGroup }>(`/projects/${projectId}/groups`, {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  transferLeader: (groupId: string, newLeaderId: string) =>
    api<{ groupId: string; leaderId: string }>(`/groups/${groupId}/leader`, {
      method: 'PUT',
      body: JSON.stringify({ newLeaderId }),
    }),
  requestJoin: (groupId: string) =>
    api<JoinRequest>(`/groups/${groupId}/join-requests`, { method: 'POST' }),
  cancelRequest: (requestId: string) =>
    api<JoinRequest>(`/join-requests/${requestId}`, { method: 'DELETE' }),
  listRequests: (groupId: string) =>
    api<{ items: JoinRequestListItem[] }>(`/groups/${groupId}/join-requests`),
  approve: (requestId: string) =>
    api<JoinRequest>(`/join-requests/${requestId}/approve`, { method: 'POST' }),
  reject: (requestId: string) =>
    api<JoinRequest>(`/join-requests/${requestId}/reject`, { method: 'POST' }),
};
