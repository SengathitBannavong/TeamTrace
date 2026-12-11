import type { TaskStatus } from './Task.js';

export type TaskAction = 'start' | 'submit' | 'confirm' | 'return';

// spec/05-design.md §4 Task state machine; anything else is an InvalidTransition (409).
export const ALLOWED: Record<TaskAction, { from: TaskStatus; to: TaskStatus }> = {
  start: { from: 'TODO', to: 'IN_PROGRESS' },
  submit: { from: 'IN_PROGRESS', to: 'IN_REVIEW' },
  confirm: { from: 'IN_REVIEW', to: 'DONE' },
  return: { from: 'IN_REVIEW', to: 'IN_PROGRESS' },
};

export type StatusChange = {
  taskId: string;
  from: TaskStatus;
  to: TaskStatus;
  actorId: string;
  at: Date;
  reason: string | null;
};
