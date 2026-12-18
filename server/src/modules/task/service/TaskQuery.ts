import type { Task, TaskSnapshot } from '../domain/Task.js';
import type { ITaskRepository } from '../repository/TaskRepository.js';

export type { TaskSnapshot };

export type MemberTask = Pick<
  Task,
  'id' | 'title' | 'complexityPoints' | 'deadline' | 'status' | 'doneAt'
>;

export interface ITaskQuery {
  getTasksForAnalysis(projectId: string): Promise<TaskSnapshot[]>;
  getMemberTasks(groupId: string, memberId: string): Promise<MemberTask[]>;
}

export class TaskQuery implements ITaskQuery {
  constructor(
    private readonly tasks: Pick<ITaskRepository, 'snapshotsOfProject' | 'listByGroup'>,
  ) {}

  getTasksForAnalysis(projectId: string): Promise<TaskSnapshot[]> {
    return this.tasks.snapshotsOfProject(projectId);
  }

  async getMemberTasks(groupId: string, memberId: string): Promise<MemberTask[]> {
    const tasks = await this.tasks.listByGroup(groupId);
    return tasks
      .filter((t) => t.assignee?.memberId === memberId)
      .map(({ id, title, complexityPoints, deadline, status, doneAt }) => ({
        id,
        title,
        complexityPoints,
        deadline,
        status,
        doneAt,
      }));
  }
}
