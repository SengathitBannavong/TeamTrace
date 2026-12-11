import type { EventBus } from '../../../common/event/EventBus.js';
import { AppError } from '../../../common/http/errors.js';
import type {
  ActiveMember,
  GroupAccess,
  GroupRole,
  IGroupService,
} from '../../project/service/GroupService.js';
import type { ComplexityPoints, Task } from '../domain/Task.js';
import { TaskAssignedEvent } from '../domain/TaskEvents.js';
import { isComplexityPoints, isWithinProjectPeriod } from '../domain/TaskRules.js';
import type { ITaskRepository } from '../repository/TaskRepository.js';

export type { Task };

export type TaskDraft = {
  title: string;
  description: string | null;
  deadline: Date;
  complexityPoints: number;
  assigneeMemberId: string;
};

export type TaskBoard = {
  tasks: Task[];
  members: ActiveMember[];
  viewer: { role: GroupRole; memberId: string | null };
};

export interface ITaskService {
  listTasks(groupId: string, actorId: string): Promise<TaskBoard>;
  createTask(groupId: string, actorId: string, draft: TaskDraft): Promise<Task>;
}

type TaskGroups = Pick<IGroupService, 'getGroupAccess' | 'listActiveMembers' | 'getProjectPeriod'>;

const ANY: GroupRole[] = ['LEADER', 'MEMBER', 'INSTRUCTOR'];
const LEADER: GroupRole[] = ['LEADER'];

const forbidden = () => new AppError('FORBIDDEN', 'You do not have access to this resource');
const invalid = (field: string, message: string) =>
  new AppError('VALIDATION_ERROR', message, { fields: [{ path: [field], message }] });

export class TaskService implements ITaskService {
  constructor(
    private readonly tasks: ITaskRepository,
    private readonly groups: TaskGroups,
    private readonly events: Pick<EventBus, 'publish'>,
  ) {}

  async listTasks(groupId: string, actorId: string): Promise<TaskBoard> {
    const access = await this.access(groupId, actorId, ANY);
    const [tasks, members] = await Promise.all([
      this.tasks.listByGroup(groupId),
      this.groups.listActiveMembers(groupId),
    ]);
    const self = members.find((m) => m.userId === actorId);
    return { tasks, members, viewer: { role: access.role, memberId: self?.memberId ?? null } };
  }

  async createTask(groupId: string, actorId: string, draft: TaskDraft): Promise<Task> {
    const access = await this.access(groupId, actorId, LEADER, true);
    const { assignee, complexityPoints } = await this.checkDraft(access, draft);

    const task = await this.tasks.create({
      groupId,
      title: draft.title,
      description: draft.description,
      deadline: draft.deadline,
      complexityPoints,
      assigneeMemberId: assignee.memberId,
    });
    this.events.publish(new TaskAssignedEvent(task.id, groupId, task.title, assignee.userId));
    return task;
  }

  // BR-09: Complexity Points, deadline inside the Project period, assignee an active member.
  private async checkDraft(
    access: GroupAccess,
    draft: TaskDraft,
  ): Promise<{ assignee: ActiveMember; complexityPoints: ComplexityPoints }> {
    if (!isComplexityPoints(draft.complexityPoints)) {
      throw invalid('complexityPoints', 'Complexity Points must be 1, 2, 3 or 5');
    }
    const period = await this.groups.getProjectPeriod(access.projectId);
    if (!period || !isWithinProjectPeriod(draft.deadline, period)) {
      throw invalid('deadline', 'The deadline must lie within the Project period');
    }
    const members = await this.groups.listActiveMembers(access.groupId);
    const assignee = members.find((m) => m.memberId === draft.assigneeMemberId);
    if (!assignee) {
      throw invalid('assigneeMemberId', 'The assignee must be an active member of this Group');
    }
    return { assignee, complexityPoints: draft.complexityPoints };
  }

  private async access(
    groupId: string,
    actorId: string,
    allowed: GroupRole[],
    writes = false,
  ): Promise<GroupAccess> {
    const access = await this.groups.getGroupAccess(groupId, actorId);
    // spec/07-api.md → Errors: a Group the caller has no relation to is reported as missing.
    if (!access) throw new AppError('NOT_FOUND', 'Group not found');
    if (!allowed.includes(access.role)) throw forbidden();
    // BR-27: a closed Project is read-only.
    if (writes && access.projectStatus === 'CLOSED') {
      throw new AppError('CONFLICT', 'The Project is closed', { reason: 'PROJECT_CLOSED' });
    }
    return access;
  }
}
