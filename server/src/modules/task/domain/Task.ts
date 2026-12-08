export const TASK_STATUSES = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const COMPLEXITY_POINTS = [1, 2, 3, 5] as const;
export type ComplexityPoints = (typeof COMPLEXITY_POINTS)[number];

export function isValidComplexityPoints(value: number): value is ComplexityPoints {
  return (COMPLEXITY_POINTS as readonly number[]).includes(value);
}

export type Task = {
  id: string;
  groupId: string;
  assigneeMemberId: string;
  assigneeName: string;
  title: string;
  description: string | null;
  deadline: Date;
  complexityPoints: ComplexityPoints;
  status: TaskStatus;
  doneAt: Date | null;
  createdAt: Date;
};

export type TaskStatusLog = {
  id: string;
  taskId: string;
  fromStatus: string;
  toStatus: TaskStatus;
  actorId: string;
  changedAt: Date;
  reason: string | null;
};

export type NewTask = {
  groupId: string;
  assigneeMemberId: string;
  title: string;
  description: string | null;
  deadline: Date;
  complexityPoints: ComplexityPoints;
  status: 'TODO';
  actorId: string;
};
