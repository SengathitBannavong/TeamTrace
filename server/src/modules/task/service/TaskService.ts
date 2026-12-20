import type { EventBus } from '../../../common/event/EventBus.js';
import { TaskCommentCreatedEvent } from '../../../common/event/TaskCommentCreatedEvent.js';
import { AppError } from '../../../common/http/errors.js';
import type {
  ActiveMember,
  GroupAccess,
  GroupRole,
  IGroupService,
} from '../../project/service/GroupService.js';
import type { ComplexityPoints, Task } from '../domain/Task.js';
import { isSafeTaskCommentLink, type TaskComment } from '../domain/TaskComment.js';
import {
  TaskAssignedEvent,
  TaskReassignedEvent,
  TaskReturnedEvent,
  TaskSubmittedEvent,
} from '../../../common/event/TaskEvents.js';
import { changesOf, type TaskHistoryEntry } from '../domain/TaskHistory.js';
import { isComplexityPoints, isWithinProjectPeriod } from '../domain/TaskRules.js';
import { ALLOWED, type TaskAction } from '../domain/TaskTransitions.js';
import type { ITaskRepository } from '../repository/TaskRepository.js';

export type { Task, TaskHistoryEntry };

export type TaskDraft = {
  title: string;
  description: string | null;
  deadline: Date;
  complexityPoints: number;
  assigneeMemberId: string;
};

export type TaskDetail = { task: Task; history: TaskHistoryEntry[] };

export type TaskBoard = {
  tasks: Task[];
  members: ActiveMember[];
  viewer: { role: GroupRole; memberId: string | null };
};

export interface ITaskService {
  listTasks(groupId: string, actorId: string): Promise<TaskBoard>;
  createTask(groupId: string, actorId: string, draft: TaskDraft): Promise<Task>;
  getTask(taskId: string, actorId: string): Promise<TaskDetail>;
  updateTask(taskId: string, actorId: string, patch: Partial<TaskDraft>): Promise<Task>;
  deleteTask(taskId: string, actorId: string): Promise<void>;
  startTask(taskId: string, actorId: string): Promise<Task>;
  submitForReview(taskId: string, actorId: string): Promise<Task>;
  confirmDone(taskId: string, actorId: string): Promise<Task>;
  returnTask(taskId: string, actorId: string, reason: string): Promise<Task>;
  listComments(taskId: string, actorId: string): Promise<TaskComment[]>;
  addComment(
    taskId: string,
    actorId: string,
    content: string,
    links: string[],
  ): Promise<TaskComment>;
}

type TaskGroups = Pick<IGroupService, 'getGroupAccess' | 'listActiveMembers' | 'getProjectPeriod'>;

const ANY: GroupRole[] = ['LEADER', 'MEMBER', 'INSTRUCTOR'];
const LEADER: GroupRole[] = ['LEADER'];

const forbidden = () => new AppError('FORBIDDEN', 'You do not have access to this resource');
const projectClosed = () =>
  new AppError('CONFLICT', 'The Project is closed', { reason: 'PROJECT_CLOSED' });
// BR-11: a Done Task cannot be edited or deleted.
const taskDone = () =>
  new AppError('CONFLICT', 'A Done Task cannot be changed', { reason: 'TASK_DONE' });
const invalid = (field: string, message: string) =>
  new AppError('VALIDATION_ERROR', message, { fields: [{ path: [field], message }] });

// BR-10: the Group Leader confirms, or the other members when the assignee is the Leader.
function confirmersOf(assigneeUserId: string | null, members: ActiveMember[]): string[] {
  const leader = members.find((m) => m.isLeader);
  if (leader && leader.userId !== assigneeUserId) return [leader.userId];
  return members.filter((m) => m.userId !== assigneeUserId).map((m) => m.userId);
}

export class TaskService implements ITaskService {
  constructor(
    private readonly tasks: ITaskRepository,
    private readonly groups: TaskGroups,
    private readonly events: Pick<EventBus, 'publish' | 'publishAsync'>,
    private readonly now: () => Date = () => new Date(),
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
    const { assignee, complexityPoints } = await this.checkFields(access, draft);

    const task = await this.tasks.create({
      groupId,
      title: draft.title,
      description: draft.description,
      deadline: draft.deadline,
      complexityPoints: complexityPoints!,
      assigneeMemberId: assignee!.memberId,
    });
    this.events.publish(
      new TaskAssignedEvent(task.id, groupId, task.title, assignee!.userId, actorId),
    );
    return task;
  }

  async getTask(taskId: string, actorId: string): Promise<TaskDetail> {
    const { task } = await this.loadTask(taskId, actorId, false);
    return { task, history: await this.tasks.historyOf(taskId) };
  }

  async listComments(taskId: string, actorId: string): Promise<TaskComment[]> {
    await this.loadTask(taskId, actorId, false);
    return this.tasks.listComments(taskId);
  }

  async addComment(
    taskId: string,
    actorId: string,
    content: string,
    links: string[],
  ): Promise<TaskComment> {
    const { task, access } = await this.loadTask(taskId, actorId, true);
    if (access.role === 'INSTRUCTOR') throw forbidden();

    const cleanedContent = content.trim();
    if (cleanedContent.length < 1 || cleanedContent.length > 2000) {
      throw invalid('content', 'Comment must contain 1 to 2000 characters');
    }
    const cleanedLinks = links.map((link) => link.trim());
    if (cleanedLinks.some((link) => link.length > 2048 || !isSafeTaskCommentLink(link))) {
      throw invalid('links', 'Links must be valid HTTP or HTTPS URLs');
    }

    const members = await this.groups.listActiveMembers(task.groupId);
    const author = members.find((member) => member.userId === actorId);
    const leader = members.find((member) => member.isLeader);
    const recipientUserIds = [
      ...new Set(
        [task.assignee?.userId, leader?.userId].filter(
          (userId): userId is string => Boolean(userId) && userId !== actorId,
        ),
      ),
    ];
    const comment = await this.tasks.createComment({
      taskId,
      authorId: actorId,
      content: cleanedContent,
      links: cleanedLinks,
    });
    await this.events.publishAsync(
      new TaskCommentCreatedEvent(
        task.id,
        task.groupId,
        task.title,
        actorId,
        author?.name ?? actorId,
        cleanedContent.slice(0, 120),
        recipientUserIds,
      ),
    );
    return comment;
  }

  async updateTask(taskId: string, actorId: string, patch: Partial<TaskDraft>): Promise<Task> {
    const { task, access } = await this.loadTask(taskId, actorId, true);
    if (access.role !== 'LEADER') throw forbidden();
    if (task.status === 'DONE') throw taskDone();
    const { assignee, complexityPoints } = await this.checkFields(access, patch);

    const fields = { ...patch, complexityPoints };
    const changes = changesOf(task, fields, assignee);
    if (changes.length === 0) return task;
    const updated = await this.tasks.update({
      taskId,
      patch: fields,
      changes,
      actorId,
      at: this.now(),
    });
    if (!updated) throw taskDone();

    if (assignee && assignee.memberId !== task.assignee?.memberId) {
      this.events.publish(
        new TaskReassignedEvent(
          task.id,
          task.groupId,
          updated.title,
          task.assignee?.userId ?? null,
          assignee.userId,
          actorId,
        ),
      );
    }
    return updated;
  }

  async deleteTask(taskId: string, actorId: string): Promise<void> {
    const { task, access } = await this.loadTask(taskId, actorId, true);
    if (access.role !== 'LEADER') throw forbidden();
    if (task.status === 'DONE' || !(await this.tasks.delete(taskId))) throw taskDone();
  }

  startTask(taskId: string, actorId: string): Promise<Task> {
    return this.moveOwnTask(taskId, actorId, 'start');
  }

  async submitForReview(taskId: string, actorId: string): Promise<Task> {
    const task = await this.moveOwnTask(taskId, actorId, 'submit');
    const members = await this.groups.listActiveMembers(task.groupId);
    this.events.publish(
      new TaskSubmittedEvent(
        task.id,
        task.groupId,
        task.title,
        actorId,
        confirmersOf(actorId, members),
      ),
    );
    return task;
  }

  confirmDone(taskId: string, actorId: string): Promise<Task> {
    return this.review(taskId, actorId, 'confirm', null);
  }

  async returnTask(taskId: string, actorId: string, reason: string): Promise<Task> {
    const task = await this.review(taskId, actorId, 'return', reason);
    if (task.assignee) {
      this.events.publish(
        new TaskReturnedEvent(task.id, task.groupId, task.title, task.assignee.userId, reason),
      );
    }
    return task;
  }

  // BR-10: only the assignee moves a Task up to In Review.
  private async moveOwnTask(taskId: string, actorId: string, action: TaskAction): Promise<Task> {
    const { task } = await this.loadTask(taskId, actorId, true);
    if (task.assignee?.userId !== actorId) throw forbidden();
    return this.transition(task, actorId, action, null);
  }

  // BR-10: the Leader, or another member when the assignee is the Leader; never the assignee.
  private async review(
    taskId: string,
    actorId: string,
    action: TaskAction,
    reason: string | null,
  ): Promise<Task> {
    const { task } = await this.loadTask(taskId, actorId, true);
    const members = await this.groups.listActiveMembers(task.groupId);
    const assigneeUserId = task.assignee?.userId ?? null;
    if (assigneeUserId === actorId || !confirmersOf(assigneeUserId, members).includes(actorId)) {
      throw forbidden();
    }
    return this.transition(task, actorId, action, reason);
  }

  private async transition(
    task: Task,
    actorId: string,
    action: TaskAction,
    reason: string | null,
  ): Promise<Task> {
    const { from, to } = ALLOWED[action];
    const moved =
      task.status === from &&
      (await this.tasks.applyTransition({
        taskId: task.id,
        from,
        to,
        actorId,
        at: this.now(),
        reason,
      }));
    if (!moved) {
      throw new AppError('INVALID_TRANSITION', `Cannot move Task from ${task.status} to ${to}`, {
        from: task.status,
        to,
      });
    }
    return moved;
  }

  private async loadTask(
    taskId: string,
    actorId: string,
    writes: boolean,
  ): Promise<{ task: Task; access: GroupAccess }> {
    const task = await this.tasks.findById(taskId);
    const access = task && (await this.groups.getGroupAccess(task.groupId, actorId));
    if (!task || !access) throw new AppError('NOT_FOUND', 'Task not found');
    if (writes && access.projectStatus === 'CLOSED') throw projectClosed();
    return { task, access };
  }

  // BR-09: Complexity Points, deadline inside the Project period, assignee an active member.
  private async checkFields(
    access: GroupAccess,
    fields: Partial<TaskDraft>,
  ): Promise<{ assignee?: ActiveMember; complexityPoints?: ComplexityPoints }> {
    const { complexityPoints, deadline, assigneeMemberId } = fields;
    if (complexityPoints !== undefined && !isComplexityPoints(complexityPoints)) {
      throw invalid('complexityPoints', 'Complexity Points must be 1, 2, 3 or 5');
    }
    if (deadline !== undefined) {
      const period = await this.groups.getProjectPeriod(access.projectId);
      if (!period || !isWithinProjectPeriod(deadline, period)) {
        throw invalid('deadline', 'The deadline must lie within the Project period');
      }
    }
    if (assigneeMemberId === undefined) return { complexityPoints };
    const members = await this.groups.listActiveMembers(access.groupId);
    const assignee = members.find((m) => m.memberId === assigneeMemberId);
    if (!assignee) {
      throw invalid('assigneeMemberId', 'The assignee must be an active member of this Group');
    }
    return { assignee, complexityPoints };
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
    if (writes && access.projectStatus === 'CLOSED') throw projectClosed();
    return access;
  }
}
