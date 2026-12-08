import type { EventBus } from '../../../common/event/EventBus.js';
import { AppError } from '../../../common/http/errors.js';
import type { IProjectTeamService } from '../../project/service/ProjectTeamService.js';
import { isValidComplexityPoints, type Task } from '../domain/Task.js';
import type { ITaskRepository } from '../repository/TaskRepository.js';

export type CreateTaskInput = {
  groupId: string;
  actorId: string;
  title: string;
  description: string | null;
  deadline: Date;
  complexityPoints: number;
  assigneeMemberId: string;
};

export interface ITaskService {
  createTask(input: CreateTaskInput): Promise<Task>;
  listTasks(groupId: string, viewerId: string): Promise<Task[]>;
}

function utcDayStart(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 0, 0, 0, 0);
}

function utcDayEnd(date: Date): number {
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate(), 23, 59, 59, 999);
}

export class TaskService implements ITaskService {
  constructor(
    private readonly tasks: ITaskRepository,
    private readonly projectTeam: IProjectTeamService,
    private readonly events: EventBus,
  ) {}

  async createTask(input: CreateTaskInput): Promise<Task> {
    const context = await this.projectTeam.getGroupContext(input.groupId);
    if (!context) throw new AppError('NOT_FOUND', 'Group not found');

    const leader = await this.projectTeam.isLeader(input.actorId, input.groupId);
    if (!leader) {
      throw new AppError('FORBIDDEN', 'Only the Group Leader can create tasks');
    }

    // BR-27: a closed Project is read-only.
    if (context.project.status === 'CLOSED') {
      throw new AppError('CONFLICT', 'Project is closed', { reason: 'PROJECT_CLOSED' });
    }

    // BR-09 / BR-28: Complexity Points must be in {1, 2, 3, 5}.
    if (!isValidComplexityPoints(input.complexityPoints)) {
      throw new AppError('VALIDATION_ERROR', 'Complexity Points must be 1, 2, 3, or 5', {
        fields: [{ path: ['complexityPoints'], message: 'Must be 1, 2, 3, or 5' }],
      });
    }

    // BR-09: assignee must be an active member of this group.
    const assignee = await this.projectTeam.getMemberById(input.assigneeMemberId, input.groupId);
    if (!assignee || assignee.status !== 'ACTIVE') {
      throw new AppError('VALIDATION_ERROR', 'Assignee must be an active member of this group', {
        fields: [
          {
            path: ['assigneeMemberId'],
            message: 'Assignee must be an active member of this group',
          },
        ],
      });
    }

    // BR-09: deadline must lie within the Project period.
    const deadlineMs = input.deadline.getTime();
    if (
      Number.isNaN(deadlineMs) ||
      deadlineMs < utcDayStart(context.project.startDate) ||
      deadlineMs > utcDayEnd(context.project.endDate)
    ) {
      throw new AppError('VALIDATION_ERROR', 'Deadline must be within the project period', {
        fields: [
          {
            path: ['deadline'],
            message: 'Deadline must be between project start date and end date',
          },
        ],
      });
    }

    const task = await this.tasks.createWithInitialLog({
      groupId: input.groupId,
      assigneeMemberId: assignee.id,
      title: input.title,
      description: input.description,
      deadline: input.deadline,
      complexityPoints: input.complexityPoints,
      status: 'TODO',
      actorId: input.actorId,
    });

    await this.events.publish({
      type: 'TaskAssigned',
      taskId: task.id,
      taskTitle: task.title,
      groupId: context.group.id,
      groupName: context.group.name,
      projectName: context.project.name,
      assigneeUserId: assignee.userId,
      deadline: task.deadline,
    });

    return task;
  }

  async listTasks(groupId: string, viewerId: string): Promise<Task[]> {
    const context = await this.projectTeam.getGroupContext(groupId);
    if (!context) throw new AppError('NOT_FOUND', 'Group not found');

    const [member, instructor] = await Promise.all([
      this.projectTeam.getMember(viewerId, groupId),
      this.projectTeam.isInstructorOf(viewerId, context.project.id),
    ]);
    if (!member && !instructor) {
      throw new AppError('FORBIDDEN', 'You do not have access to this group');
    }

    return this.tasks.listByGroup(groupId);
  }
}
