import { api } from './client';

// `studentCode` (MSSV) is filled only for an Instructor of the Project.
export type GroupMember = {
  userId: string;
  name: string;
  isLeader: boolean;
  // Sent to an Instructor of the Project only.
  memberId?: string;
  studentCode?: string | null;
};

// UC06: what the Group works on. The Group Leader or an Instructor fills it in.
export type GroupInfo = {
  topic?: string | null;
  description?: string | null;
  documentUrl?: string | null;
};

export type ProjectGroup = GroupInfo & {
  id: string;
  name: string;
  leaderId: string;
  members: GroupMember[];
  /** The signed-in Student's own pending join request to this Group. */
  myRequestId?: string;
};

export type UngroupedStudent = { userId: string; name: string; studentCode?: string | null };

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
    // Only an Instructor of the Project receives `ungrouped`.
    api<{ groups: ProjectGroup[]; ungrouped?: UngroupedStudent[] }>(
      `/projects/${projectId}/groups`,
    ),
  // An Instructor names the Leader; a Student becomes the Leader.
  create: (projectId: string, name: string, leaderId?: string) =>
    api<{ group: CreatedGroup }>(`/projects/${projectId}/groups`, {
      method: 'POST',
      body: JSON.stringify({ name, leaderId }),
    }),
  // An empty text clears the field.
  update: (groupId: string, edit: GroupInfo & { name?: string }) =>
    api<{ group: GroupInfo & { id: string; name?: string } }>(`/groups/${groupId}`, {
      method: 'PATCH',
      body: JSON.stringify(edit),
    }),
  delete: (groupId: string) => api<void>(`/groups/${groupId}`, { method: 'DELETE' }),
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
