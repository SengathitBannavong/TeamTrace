import type { TaskSnapshot } from '../domain/Task.js';
import type { ITaskRepository } from '../repository/TaskRepository.js';

export type { TaskSnapshot };

export interface ITaskQuery {
  getTasksForAnalysis(projectId: string): Promise<TaskSnapshot[]>;
}

export class TaskQuery implements ITaskQuery {
  constructor(private readonly tasks: Pick<ITaskRepository, 'snapshotsOfProject'>) {}

  getTasksForAnalysis(projectId: string): Promise<TaskSnapshot[]> {
    return this.tasks.snapshotsOfProject(projectId);
  }
}
