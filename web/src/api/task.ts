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

export type TaskAction = 'start' | 'submit' | 'confirm' | 'return';

export const taskApi = {
  board: (groupId: string) => api<TaskBoard>(`/groups/${groupId}/tasks`),
  create: (groupId: string, draft: TaskDraft) =>
    api<{ task: Task }>(`/groups/${groupId}/tasks`, {
      method: 'POST',
      body: JSON.stringify(draft),
    }),
  move: (taskId: string, action: TaskAction, reason?: string) =>
    api<{ task: Task }>(`/tasks/${taskId}/${action}`, {
      method: 'POST',
      body: reason === undefined ? undefined : JSON.stringify({ reason }),
    }),
};
