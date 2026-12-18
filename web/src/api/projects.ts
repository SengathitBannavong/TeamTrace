import { api } from './client';

export type StudentProject = {
  id: string;
  name: string;
  term: string;
  courseCode: string;
  classCode: string;
  startDate: string;
  endDate: string;
  // BR-33: end date + 30 days, when the Project closes by itself.
  closesAt: string;
  status: 'ACTIVE' | 'CLOSED';
  groupingLocked: boolean;
  joinCode?: string;
};

export type NewProjectInput = {
  name: string;
  term: string;
  courseCode: string;
  classCode: string;
  startDate: string;
  endDate: string;
};

export type ProjectEdit = Partial<
  Pick<NewProjectInput, 'term' | 'courseCode' | 'classCode' | 'endDate'>
>;

export const projectApi = {
  listMine: () => api<{ projects: StudentProject[] }>('/projects'),
  create: (input: NewProjectInput) =>
    api<{ project: StudentProject }>('/projects', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  update: (projectId: string, edit: ProjectEdit) =>
    api<{ project: StudentProject }>(`/projects/${projectId}`, {
      method: 'PATCH',
      body: JSON.stringify(edit),
    }),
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
