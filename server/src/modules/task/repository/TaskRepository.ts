import type { PrismaClient } from '../../../generated/prisma/client.js';
import type {
  ComplexityPoints,
  NewTask,
  Task,
  TaskSnapshot,
  TaskStatus,
  TaskStatusLogEntry,
} from '../domain/Task.js';

export interface ITaskRepository {
  create(task: NewTask): Promise<Task>;
  listByGroup(groupId: string): Promise<Task[]>;
  snapshotsOfProject(projectId: string): Promise<TaskSnapshot[]>;
}

const taskSelect = {
  id: true,
  group_id: true,
  title: true,
  description: true,
  deadline: true,
  complexity_points: true,
  status: true,
  done_at: true,
  created_at: true,
  group_member: { select: { id: true, user_id: true, app_user: { select: { name: true } } } },
} as const;

type TaskRow = {
  id: string;
  group_id: string;
  title: string;
  description: string | null;
  deadline: Date;
  complexity_points: number;
  status: string;
  done_at: Date | null;
  created_at: Date;
  group_member: { id: string; user_id: string; app_user: { name: string } } | null;
};

type LogRow = {
  from_status: string;
  to_status: string;
  actor_id: string;
  changed_at: Date;
  reason: string | null;
};

const toTask = (row: TaskRow): Task => ({
  id: row.id,
  groupId: row.group_id,
  title: row.title,
  description: row.description,
  deadline: row.deadline,
  complexityPoints: row.complexity_points as ComplexityPoints,
  status: row.status as TaskStatus,
  doneAt: row.done_at,
  createdAt: row.created_at,
  assignee: row.group_member && {
    memberId: row.group_member.id,
    userId: row.group_member.user_id,
    name: row.group_member.app_user.name,
  },
});

const toLogEntry = (row: LogRow): TaskStatusLogEntry => ({
  fromStatus: row.from_status as TaskStatus,
  toStatus: row.to_status as TaskStatus,
  actorId: row.actor_id,
  changedAt: row.changed_at,
  reason: row.reason,
});

export class PrismaTaskRepository implements ITaskRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(task: NewTask): Promise<Task> {
    const row = await this.prisma.task.create({
      data: {
        group_id: task.groupId,
        assignee_member_id: task.assigneeMemberId,
        title: task.title,
        description: task.description,
        deadline: task.deadline,
        complexity_points: task.complexityPoints,
      },
      select: taskSelect,
    });
    return toTask(row);
  }

  async listByGroup(groupId: string): Promise<Task[]> {
    const rows = await this.prisma.task.findMany({
      where: { group_id: groupId },
      select: taskSelect,
      orderBy: [{ deadline: 'asc' }, { created_at: 'asc' }],
    });
    return rows.map(toTask);
  }

  async snapshotsOfProject(projectId: string): Promise<TaskSnapshot[]> {
    const rows = await this.prisma.task.findMany({
      where: { student_group: { project_id: projectId } },
      select: {
        id: true,
        group_id: true,
        complexity_points: true,
        deadline: true,
        status: true,
        done_at: true,
        group_member: { select: { user_id: true } },
        task_status_log: {
          select: {
            from_status: true,
            to_status: true,
            actor_id: true,
            changed_at: true,
            reason: true,
          },
          orderBy: { changed_at: 'asc' },
        },
      },
    });
    return rows.map((row) => ({
      id: row.id,
      groupId: row.group_id,
      assigneeUserId: row.group_member?.user_id ?? null,
      complexityPoints: row.complexity_points as ComplexityPoints,
      deadline: row.deadline,
      status: row.status as TaskStatus,
      doneAt: row.done_at,
      history: row.task_status_log.map(toLogEntry),
    }));
  }
}
