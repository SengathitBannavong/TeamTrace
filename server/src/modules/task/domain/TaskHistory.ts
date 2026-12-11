import type { Task, TaskAssignee, TaskPatch, TaskStatus } from './Task.js';

export const EDITABLE_FIELDS = [
  'title',
  'description',
  'deadline',
  'complexityPoints',
  'assignee',
] as const;
export type EditableField = (typeof EDITABLE_FIELDS)[number];

// Description can be 5000 characters, so only the fact that it changed is kept.
export type TaskChange =
  | { field: 'description' }
  | {
      field: Exclude<EditableField, 'description'>;
      from: string | number | null;
      to: string | number;
    };

export type TaskHistoryEntry = {
  actorId: string;
  actorName: string;
  changedAt: Date;
} & (
  | { kind: 'STATUS'; fromStatus: TaskStatus; toStatus: TaskStatus; reason: string | null }
  | { kind: 'EDIT'; changes: TaskChange[] }
);

// task_status_log is the Task history (US-16 AC3). An edit is stored as a row whose status does
// not change (from = to) and whose reason holds the changed fields, so db/ddl.sql stays as it is.
export const isEditRow = (row: { fromStatus: string; toStatus: string }) =>
  row.fromStatus === row.toStatus;

export const encodeChanges = (changes: TaskChange[]): string => JSON.stringify({ changes });

export function decodeChanges(reason: string | null): TaskChange[] {
  try {
    const parsed: unknown = JSON.parse(reason ?? '');
    const changes = (parsed as { changes?: unknown }).changes;
    return Array.isArray(changes) ? (changes as TaskChange[]) : [];
  } catch {
    return [];
  }
}

export function changesOf(
  task: Task,
  patch: TaskPatch,
  newAssignee: TaskAssignee | undefined,
): TaskChange[] {
  const changes: TaskChange[] = [];
  if (patch.title !== undefined && patch.title !== task.title) {
    changes.push({ field: 'title', from: task.title, to: patch.title });
  }
  if (patch.description !== undefined && patch.description !== task.description) {
    changes.push({ field: 'description' });
  }
  if (patch.deadline && patch.deadline.getTime() !== task.deadline.getTime()) {
    changes.push({
      field: 'deadline',
      from: task.deadline.toISOString(),
      to: patch.deadline.toISOString(),
    });
  }
  if (patch.complexityPoints !== undefined && patch.complexityPoints !== task.complexityPoints) {
    changes.push({
      field: 'complexityPoints',
      from: task.complexityPoints,
      to: patch.complexityPoints,
    });
  }
  if (newAssignee && newAssignee.memberId !== task.assignee?.memberId) {
    changes.push({ field: 'assignee', from: task.assignee?.name ?? null, to: newAssignee.name });
  }
  return changes;
}
