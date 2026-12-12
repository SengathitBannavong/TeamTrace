import { api } from './client';

export type StudentProject = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: 'ACTIVE' | 'CLOSED';
  groupingLocked: boolean;
};

export const projectApi = {
  listMine: () => api<{ projects: StudentProject[] }>('/projects'),
  joinByCode: (joinCode: string, acceptDataNotice: boolean) =>
    api<{ project: StudentProject }>('/projects/join', {
      method: 'POST',
      body: JSON.stringify({ joinCode, acceptDataNotice }),
    }),
  close: (projectId: string) =>
    api<{ project: StudentProject }>(`/projects/${projectId}/close`, {
      method: 'POST',
    }),
  delete: (projectId: string, confirmationName: string) =>
    api<void>(`/projects/${projectId}`, {
      method: 'DELETE',
      body: JSON.stringify({ confirmationName }),
    }),

  setGroupingLock: (projectId: string, locked: boolean) =>
    api<{ groupingLocked: boolean }>(`/projects/${projectId}/grouping-lock`, {
      method: 'PUT',
      body: JSON.stringify({ locked }),
    }),
  assignStudent: (projectId: string, userId: string, targetGroupId: string) =>
    api<{ projectId: string; userId: string; targetGroupId: string }>(
      `/projects/${projectId}/students/${userId}/group`,
      {
        method: 'PUT',
        body: JSON.stringify({ targetGroupId }),
      },
    ),
  leaveGroup: (groupId: string) =>
    api<{ groupId: string; userId: string }>(`/groups/${groupId}/leave`, {
      method: 'POST',
    }),
};
