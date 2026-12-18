import { api } from './client';

export type GroupMember = { userId: string; name: string; isLeader: boolean };

// GET /projects/:projectId/groups is spec'd but not built on the server yet (spec/07-api.md UC06).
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

export const groupApi = {
  list: (projectId: string) => api<{ groups: ProjectGroup[] }>(`/projects/${projectId}/groups`),
  create: (projectId: string, name: string) =>
    api<{ group: CreatedGroup }>(`/projects/${projectId}/groups`, {
      method: 'POST',
      body: JSON.stringify({ name }),
    }),
  requestJoin: (groupId: string) =>
    api<JoinRequest>(`/groups/${groupId}/join-requests`, { method: 'POST' }),
  cancelRequest: (requestId: string) =>
    api<JoinRequest>(`/join-requests/${requestId}`, { method: 'DELETE' }),
  listRequests: (groupId: string) =>
    api<{ items: JoinRequest[] }>(`/groups/${groupId}/join-requests`),
  approve: (requestId: string) =>
    api<JoinRequest>(`/join-requests/${requestId}/approve`, { method: 'POST' }),
  reject: (requestId: string) =>
    api<JoinRequest>(`/join-requests/${requestId}/reject`, { method: 'POST' }),
};
