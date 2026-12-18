import { api } from './client';
import type { TaskStatus } from '@/components/TaskStatusBadge';

export type { TaskStatus };
export type ComplexityPoints = 1 | 2 | 3 | 5;
export type GroupRole = 'LEADER' | 'MEMBER' | 'INSTRUCTOR';

export type Task = {
  id: string;
  groupId: string;
  title: string;
  description: string | null;
  deadline: string;
  complexityPoints: ComplexityPoints;
  status: TaskStatus;
  doneAt: string | null;
  createdAt: string;
  assignee: { memberId: string; userId: string; name: string } | null;
};

export type GroupMember = { memberId: string; userId: string; name: string; isLeader: boolean };

export type TaskBoard = {
  tasks: Task[];
  members: GroupMember[];
  viewer: { role: GroupRole; memberId: string | null };
};

export type TaskDraft = {
  title: string;
  description: string | null;
  deadline: string;
  complexityPoints: ComplexityPoints;
  assigneeMemberId: string;
};

export type TaskChange =
  | { field: 'description' }
  | {
      field: 'title' | 'deadline' | 'complexityPoints' | 'assignee';
      from: string | number | null;
      to: string | number;
    };

export type TaskHistoryEntry = { actorId: string; actorName: string; changedAt: string } & (
  | { kind: 'STATUS'; fromStatus: TaskStatus; toStatus: TaskStatus; reason: string | null }
  | { kind: 'EDIT'; changes: TaskChange[] }
);

export type TaskComment = {
  id: string;
  taskId: string;
  authorId: string;
  authorName: string;
  content: string;
  links: string[];
  createdAt: string;
};

export type PointSuggestion = {
  points: ComplexityPoints | null;
  overFive: boolean;
  reason: string;
  splitParts: string[];
};
export type SuggestResult = { suggestion: PointSuggestion } | { suggestion: null; message: string };

export type TaskAction = 'start' | 'submit' | 'confirm' | 'return';

export const taskApi = {
  board: (groupId: string) => api<TaskBoard>(`/groups/${groupId}/tasks`),
  create: (groupId: string, draft: TaskDraft) =>
    api<{ task: Task }>(`/groups/${groupId}/tasks`, {
      method: 'POST',
      body: JSON.stringify(draft),
    }),
  suggestPoints: (groupId: string, input: { title: string; description: string }) =>
    api<SuggestResult>(`/groups/${groupId}/tasks/suggest-points`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  get: (taskId: string) => api<{ task: Task; history: TaskHistoryEntry[] }>(`/tasks/${taskId}`),
  comments: (taskId: string) => api<{ comments: TaskComment[] }>(`/tasks/${taskId}/comments`),
  addComment: (taskId: string, input: { content: string; links: string[] }) =>
    api<{ comment: TaskComment }>(`/tasks/${taskId}/comments`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  update: (taskId: string, patch: Partial<TaskDraft>) =>
    api<{ task: Task }>(`/tasks/${taskId}`, { method: 'PATCH', body: JSON.stringify(patch) }),
  remove: (taskId: string) => api<void>(`/tasks/${taskId}`, { method: 'DELETE' }),
  move: (taskId: string, action: TaskAction, reason?: string) =>
    api<{ task: Task }>(`/tasks/${taskId}/${action}`, {
      method: 'POST',
      body: reason === undefined ? undefined : JSON.stringify({ reason }),
    }),
};
