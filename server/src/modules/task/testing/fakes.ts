import type {
  NewTask,
  Task,
  TaskAssignee,
  TaskSnapshot,
  TaskStatusLogEntry,
} from '../domain/Task.js';
import type { StatusChange } from '../domain/TaskTransitions.js';
import type { ITaskRepository } from '../repository/TaskRepository.js';

type StoredTask = Omit<Task, 'assignee'> & { assigneeMemberId: string | null; projectId: string };

export class InMemoryTaskRepository implements ITaskRepository {
  readonly rows: StoredTask[] = [];
  readonly logs: (TaskStatusLogEntry & { taskId: string })[] = [];

  constructor(
    private readonly assigneeOf: (memberId: string) => TaskAssignee | null,
    private readonly projectOf: (groupId: string) => string,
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
          .filter((l) => l.taskId === r.id)
          .map(({ taskId: _taskId, ...entry }) => entry),
      }));
  }

  private toTask({ assigneeMemberId, projectId: _projectId, ...row }: StoredTask): Task {
    return { ...row, assignee: assigneeMemberId ? this.assigneeOf(assigneeMemberId) : null };
  }
}
