import type { PrismaClient } from '../../../common/persistence/prisma.js';
import type { ComplexityPoints, NewTask, Task, TaskStatus } from '../domain/Task.js';

export interface ITaskRepository {
  createWithInitialLog(input: NewTask): Promise<Task>;
  listByGroup(groupId: string): Promise<Task[]>;
}

const toTask = (row: {
  id: string;
  group_id: string;
  assignee_member_id: string | null;
  title: string;
  description: string | null;
  deadline: Date;
  complexity_points: number;
  status: string;
  done_at: Date | null;
  created_at: Date;
  group_member: { app_user: { name: string } } | null;
}): Task => ({
  id: row.id,
  groupId: row.group_id,
  assigneeMemberId: row.assignee_member_id ?? '',
  assigneeName: row.group_member?.app_user.name ?? '',
  title: row.title,
  description: row.description,
  deadline: row.deadline,
  complexityPoints: row.complexity_points as ComplexityPoints,
  status: row.status as TaskStatus,
  doneAt: row.done_at,
  createdAt: row.created_at,
});

export class PrismaTaskRepository implements ITaskRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async createWithInitialLog(input: NewTask): Promise<Task> {
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.task.create({
        data: {
          group_id: input.groupId,
          assignee_member_id: input.assigneeMemberId,
          title: input.title,
          description: input.description,
          deadline: input.deadline,
          complexity_points: input.complexityPoints,
          status: input.status,
        },
        include: { group_member: { include: { app_user: { select: { name: true } } } } },
      });

      await tx.task_status_log.create({
        data: {
          task_id: created.id,
          from_status: 'NONE',
          to_status: input.status,
          actor_id: input.actorId,
          reason: null,
        },
      });

      return toTask(created);
    });
  }

  async listByGroup(groupId: string): Promise<Task[]> {
    const rows = await this.prisma.task.findMany({
      where: { group_id: groupId },
      include: { group_member: { include: { app_user: { select: { name: true } } } } },
      orderBy: { created_at: 'desc' },
    });
    return rows.map(toTask);
  }
}
