export const TASK_STATUSES = ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

// BR-09
export const COMPLEXITY_POINTS = [1, 2, 3, 5] as const;
export type ComplexityPoints = (typeof COMPLEXITY_POINTS)[number];

export type TaskAssignee = { memberId: string; userId: string; name: string };

export type Task = {
  id: string;
  groupId: string;
  title: string;
  description: string | null;
  deadline: Date;
  complexityPoints: ComplexityPoints;
  status: TaskStatus;
  doneAt: Date | null;
  createdAt: Date;
  assignee: TaskAssignee | null;
};

export type NewTask = {
  groupId: string;
  title: string;
  description: string | null;
  deadline: Date;
  complexityPoints: ComplexityPoints;
  assigneeMemberId: string;
};

export type TaskPatch = Partial<Omit<NewTask, 'groupId'>>;

export type TaskStatusLogEntry = {
  fromStatus: TaskStatus;
  toStatus: TaskStatus;
  actorId: string;
  changedAt: Date;
  reason: string | null;
};

// spec/05-design.md → ITaskQuery: what the analysis reads.
export type TaskSnapshot = {
  id: string;
  groupId: string;
  assigneeUserId: string | null;
  complexityPoints: ComplexityPoints;
  deadline: Date;
  status: TaskStatus;
  doneAt: Date | null;
  history: TaskStatusLogEntry[];
};
