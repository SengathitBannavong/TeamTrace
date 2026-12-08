import { api } from './client';

export type TaskStatus = 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE';
export const COMPLEXITY_POINTS = [1, 2, 3, 5] as const;
export type ComplexityPoints = (typeof COMPLEXITY_POINTS)[number];

export type Task = {
  id: string;
  groupId: string;
  assigneeMemberId: string;
  assigneeName: string;
  title: string;
  description: string | null;
  deadline: string;
  complexityPoints: ComplexityPoints;
  status: TaskStatus;
  doneAt: string | null;
  createdAt: string;
};

export type GroupMember = {
  id: string;
  groupId: string;
  userId: string;
  name: string;
  email: string;
  isLeader: boolean;
  status: 'ACTIVE' | 'LEFT';
};

export type ProjectInfo = {
  id: string;
  name: string;
  startDate: string;
  endDate: string;
  status: 'ACTIVE' | 'CLOSED';
};

export type GroupDetail = {
  id: string;
  name: string;
  project: ProjectInfo;
  members: GroupMember[];
  currentUserIsLeader: boolean;
};

export type UserGroupSummary = {
  groupId: string;
  groupName: string;
  projectId: string;
  projectName: string;
  projectStartDate: string;
  projectEndDate: string;
  projectStatus: 'ACTIVE' | 'CLOSED';
  isLeader: boolean;
};

export type CreateTaskPayload = {
  title: string;
  description: string | null;
  deadline: string;
  complexityPoints: ComplexityPoints;
  assigneeMemberId: string;
};

export const taskApi = {
  listMyGroups: () => api<{ groups: UserGroupSummary[] }>('/groups/mine'),
  getGroup: (groupId: string) => api<{ group: GroupDetail }>(`/groups/${groupId}`),
  listTasks: (groupId: string) => api<{ tasks: Task[] }>(`/groups/${groupId}/tasks`),
  createTask: (groupId: string, payload: CreateTaskPayload) =>
    api<{ task: Task }>(`/groups/${groupId}/tasks`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
};
