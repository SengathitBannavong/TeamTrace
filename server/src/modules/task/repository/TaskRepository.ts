import type { PrismaClient } from '../../../generated/prisma/client.js';
import type {
  ComplexityPoints,
  NewTask,
  Task,
  TaskPatch,
  TaskSnapshot,
  TaskStatus,
  TaskStatusLogEntry,
} from '../domain/Task.js';
import type { TaskComment } from '../domain/TaskComment.js';
import {
  decodeChanges,
  encodeChanges,
  isEditRow,
  type TaskChange,
  type TaskHistoryEntry,
} from '../domain/TaskHistory.js';
import type { StatusChange } from '../domain/TaskTransitions.js';

export type TaskEdit = {
  taskId: string;
  patch: TaskPatch;
  changes: TaskChange[];
  actorId: string;
  at: Date;
};

export type NewTaskComment = {
  taskId: string;
  authorId: string;
  content: string;
  links: string[];
};

export interface ITaskRepository {
  create(task: NewTask): Promise<Task>;
  listByGroup(groupId: string): Promise<Task[]>;
  findById(taskId: string): Promise<Task | null>;
  /** @returns null when the Task is gone or no longer in `change.from` (a concurrent change won) */
  applyTransition(change: StatusChange): Promise<Task | null>;
  /** @returns null when the Task is gone or became DONE meanwhile (BR-11) */
  update(edit: TaskEdit): Promise<Task | null>;
  historyOf(taskId: string): Promise<TaskHistoryEntry[]>;
  createComment(comment: NewTaskComment): Promise<TaskComment>;
  listComments(taskId: string): Promise<TaskComment[]>;
  /** @returns false when the Task is gone or became DONE meanwhile (BR-11) */
  delete(taskId: string): Promise<boolean>;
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

type CommentRow = {
  id: string;
  task_id: string;
  author_id: string;
  content: string;
  link: string | null;
  created_at: Date;
  app_user: { name: string };
  task_comment_link: { url: string }[];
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

  async findById(taskId: string): Promise<Task | null> {
    const row = await this.prisma.task.findUnique({ where: { id: taskId }, select: taskSelect });
    return row && toTask(row);
  }

  applyTransition(change: StatusChange): Promise<Task | null> {
    return this.prisma.$transaction(async (tx) => {
      // Row lock: a double click must not apply the same transition twice.
      const [current] = await tx.$queryRaw<{ status: string }[]>`
        SELECT status FROM task WHERE id = ${change.taskId}::uuid FOR UPDATE`;
      if (current?.status !== change.from) return null;

      const row = await tx.task.update({
        where: { id: change.taskId },
        data: { status: change.to, done_at: change.to === 'DONE' ? change.at : null },
        select: taskSelect,
      });
      await tx.task_status_log.create({
        data: {
          task_id: change.taskId,
          from_status: change.from,
          to_status: change.to,
          actor_id: change.actorId,
          changed_at: change.at,
          reason: change.reason,
        },
      });
      return toTask(row);
    });
  }

  update(edit: TaskEdit): Promise<Task | null> {
    return this.prisma.$transaction(async (tx) => {
      const [current] = await tx.$queryRaw<{ status: string }[]>`
        SELECT status FROM task WHERE id = ${edit.taskId}::uuid FOR UPDATE`;
      if (!current || current.status === 'DONE') return null;

      const { patch } = edit;
      const row = await tx.task.update({
        where: { id: edit.taskId },
        data: {
          title: patch.title,
          description: patch.description,
          deadline: patch.deadline,
          complexity_points: patch.complexityPoints,
          assignee_member_id: patch.assigneeMemberId,
        },
        select: taskSelect,
      });
      await tx.task_status_log.create({
        data: {
          task_id: edit.taskId,
          from_status: current.status,
          to_status: current.status,
          actor_id: edit.actorId,
          changed_at: edit.at,
          reason: encodeChanges(edit.changes),
        },
      });
      return toTask(row);
    });
  }

  delete(taskId: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const [current] = await tx.$queryRaw<{ status: string }[]>`
        SELECT status FROM task WHERE id = ${taskId}::uuid FOR UPDATE`;
      if (!current || current.status === 'DONE') return false;
      // The status log and comments go with it (ON DELETE CASCADE), so the analysis never sees it.
      await tx.task.delete({ where: { id: taskId } });
      return true;
    });
  }

  async historyOf(taskId: string): Promise<TaskHistoryEntry[]> {
    const rows = await this.prisma.task_status_log.findMany({
      where: { task_id: taskId },
      select: {
        from_status: true,
        to_status: true,
        actor_id: true,
        changed_at: true,
        reason: true,
        app_user: { select: { name: true } },
      },
      orderBy: [{ changed_at: 'asc' }, { created_at: 'asc' }],
    });
    return rows.map((row): TaskHistoryEntry => {
      const entry = toLogEntry(row);
      const who = {
        actorId: entry.actorId,
        actorName: row.app_user.name,
        changedAt: entry.changedAt,
      };
      return isEditRow(entry)
        ? { ...who, kind: 'EDIT', changes: decodeChanges(entry.reason) }
        : { ...who, kind: 'STATUS', ...entry };
    });
  }

  async createComment(comment: NewTaskComment): Promise<TaskComment> {
    const row = await this.prisma.task_comment.create({
      data: {
        task_id: comment.taskId,
        author_id: comment.authorId,
        content: comment.content,
        task_comment_link: {
          create: comment.links.map((url, position) => ({ url, position })),
        },
      },
      select: {
        id: true,
        task_id: true,
        author_id: true,
        content: true,
        link: true,
        created_at: true,
        app_user: { select: { name: true } },
        task_comment_link: { select: { url: true }, orderBy: { position: 'asc' } },
      },
    });
    return this.toComment(row);
  }

  async listComments(taskId: string): Promise<TaskComment[]> {
    const rows = await this.prisma.task_comment.findMany({
      where: { task_id: taskId },
      select: {
        id: true,
        task_id: true,
        author_id: true,
        content: true,
        link: true,
        created_at: true,
        app_user: { select: { name: true } },
        task_comment_link: { select: { url: true }, orderBy: { position: 'asc' } },
      },
      orderBy: [{ created_at: 'asc' }, { id: 'asc' }],
    });
    return rows.map((row) => this.toComment(row));
  }

  private toComment(row: CommentRow): TaskComment {
    const links = row.task_comment_link.map(({ url }) => url);
    if (row.link && !links.includes(row.link)) links.unshift(row.link);
    return {
      id: row.id,
      taskId: row.task_id,
      authorId: row.author_id,
      authorName: row.app_user.name,
      content: row.content,
      links,
      createdAt: row.created_at,
    };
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
      history: row.task_status_log.map(toLogEntry).filter((entry) => !isEditRow(entry)),
    }));
  }
}
