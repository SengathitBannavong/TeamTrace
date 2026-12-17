import type {
  NewTask,
  Task,
  TaskAssignee,
  TaskSnapshot,
  TaskStatusLogEntry,
} from '../domain/Task.js';
import type { TaskComment } from '../domain/TaskComment.js';
import {
  decodeChanges,
  encodeChanges,
  isEditRow,
  type TaskHistoryEntry,
} from '../domain/TaskHistory.js';
import type { StatusChange } from '../domain/TaskTransitions.js';
import type { ITaskRepository, NewTaskComment, TaskEdit } from '../repository/TaskRepository.js';

type StoredTask = Omit<Task, 'assignee'> & { assigneeMemberId: string | null; projectId: string };

export class InMemoryTaskRepository implements ITaskRepository {
  readonly rows: StoredTask[] = [];
  readonly logs: (TaskStatusLogEntry & { taskId: string })[] = [];
  readonly comments: TaskComment[] = [];
  private commentSequence = 0;

  constructor(
    private readonly assigneeOf: (memberId: string) => TaskAssignee | null,
    private readonly projectOf: (groupId: string) => string,
    private readonly nameOf: (userId: string) => string = (userId) => userId,
  ) {}

  async create(task: NewTask): Promise<Task> {
    const row: StoredTask = {
      id: crypto.randomUUID(),
      groupId: task.groupId,
      projectId: this.projectOf(task.groupId),
      title: task.title,
      description: task.description,
      deadline: task.deadline,
      complexityPoints: task.complexityPoints,
      status: 'TODO',
      doneAt: null,
      createdAt: new Date(),
      assigneeMemberId: task.assigneeMemberId,
    };
    this.rows.push(row);
    return this.toTask(row);
  }

  async listByGroup(groupId: string): Promise<Task[]> {
    return this.rows.filter((r) => r.groupId === groupId).map((r) => this.toTask(r));
  }

  async findById(taskId: string): Promise<Task | null> {
    const row = this.rows.find((r) => r.id === taskId);
    return row ? this.toTask(row) : null;
  }

  async applyTransition(change: StatusChange): Promise<Task | null> {
    const row = this.rows.find((r) => r.id === change.taskId);
    if (row?.status !== change.from) return null;
    row.status = change.to;
    row.doneAt = change.to === 'DONE' ? change.at : null;
    const { taskId, from, to, actorId, at, reason } = change;
    this.logs.push({ taskId, fromStatus: from, toStatus: to, actorId, changedAt: at, reason });
    return this.toTask(row);
  }

  async update({ taskId, patch, changes, actorId, at }: TaskEdit): Promise<Task | null> {
    const row = this.rows.find((r) => r.id === taskId);
    if (!row || row.status === 'DONE') return null;
    const defined = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined));
    Object.assign(row, defined);
    const { status } = row;
    this.logs.push({
      taskId,
      fromStatus: status,
      toStatus: status,
      actorId,
      changedAt: at,
      reason: encodeChanges(changes),
    });
    return this.toTask(row);
  }

  async delete(taskId: string): Promise<boolean> {
    const index = this.rows.findIndex((r) => r.id === taskId);
    if (index < 0 || this.rows[index].status === 'DONE') return false;
    this.rows.splice(index, 1);
    for (let i = this.logs.length - 1; i >= 0; i--) {
      if (this.logs[i].taskId === taskId) this.logs.splice(i, 1);
    }
    return true;
  }

  async historyOf(taskId: string): Promise<TaskHistoryEntry[]> {
    return this.logs
      .filter((l) => l.taskId === taskId)
      .map(({ taskId: _taskId, ...entry }): TaskHistoryEntry => {
        const who = {
          actorId: entry.actorId,
          actorName: this.nameOf(entry.actorId),
          changedAt: entry.changedAt,
        };
        return isEditRow(entry)
          ? { ...who, kind: 'EDIT', changes: decodeChanges(entry.reason) }
          : { ...who, kind: 'STATUS', ...entry };
      });
  }

  async createComment(comment: NewTaskComment): Promise<TaskComment> {
    const created: TaskComment = {
      id: crypto.randomUUID(),
      taskId: comment.taskId,
      authorId: comment.authorId,
      authorName: this.nameOf(comment.authorId),
      content: comment.content,
      links: [...comment.links],
      createdAt: new Date(Date.now() + this.commentSequence++),
    };
    this.comments.push(created);
    return created;
  }

  async listComments(taskId: string): Promise<TaskComment[]> {
    return this.comments
      .filter((comment) => comment.taskId === taskId)
      .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime() || a.id.localeCompare(b.id));
  }

  async snapshotsOfProject(projectId: string): Promise<TaskSnapshot[]> {
    return this.rows
      .filter((r) => r.projectId === projectId)
      .map((r) => ({
        id: r.id,
        groupId: r.groupId,
        assigneeUserId: this.toTask(r).assignee?.userId ?? null,
        complexityPoints: r.complexityPoints,
        deadline: r.deadline,
        status: r.status,
        doneAt: r.doneAt,
        history: this.logs
          .filter((l) => l.taskId === r.id && !isEditRow(l))
          .map(({ taskId: _taskId, ...entry }) => entry),
      }));
  }

  private toTask({ assigneeMemberId, projectId: _projectId, ...row }: StoredTask): Task {
    return { ...row, assignee: assigneeMemberId ? this.assigneeOf(assigneeMemberId) : null };
  }
}
