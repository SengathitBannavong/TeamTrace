import type {
  GroupContext,
  GroupDetail,
  GroupMember,
  IProjectTeamService,
  Project,
  UserGroupSummary,
} from '../../project/service/ProjectTeamService.js';
import type { ComplexityPoints, NewTask, Task, TaskStatusLog } from '../domain/Task.js';
import type { ITaskRepository } from '../repository/TaskRepository.js';

export class InMemoryTaskRepository implements ITaskRepository {
  readonly tasks: Task[] = [];
  readonly statusLogs: TaskStatusLog[] = [];
  private nextId = 1;

  constructor(private readonly memberNames: Map<string, string>) {}

  async createWithInitialLog(input: NewTask): Promise<Task> {
    const taskId = `00000000-0000-4000-8000-${String(this.nextId++).padStart(12, '0')}`;
    const now = new Date();
    const task: Task = {
      id: taskId,
      groupId: input.groupId,
      assigneeMemberId: input.assigneeMemberId,
      assigneeName: this.memberNames.get(input.assigneeMemberId) ?? '',
      title: input.title,
      description: input.description,
      deadline: input.deadline,
      complexityPoints: input.complexityPoints as ComplexityPoints,
      status: input.status,
      doneAt: null,
      createdAt: now,
    };
    const log: TaskStatusLog = {
      id: `log-${this.statusLogs.length + 1}`,
      taskId,
      fromStatus: 'NONE',
      toStatus: input.status,
      actorId: input.actorId,
      changedAt: now,
      reason: null,
    };
    this.tasks.push(task);
    this.statusLogs.push(log);
    return task;
  }

  async listByGroup(groupId: string): Promise<Task[]> {
    return this.tasks.filter((t) => t.groupId === groupId);
  }
}

export class InMemoryProjectTeamService implements IProjectTeamService {
  readonly projects = new Map<string, Project>();
  readonly groups = new Map<string, { id: string; projectId: string; name: string }>();
  readonly members: GroupMember[] = [];
  readonly instructors = new Set<string>(); // `${projectId}:${userId}`

  seedProject(project: Project): void {
    this.projects.set(project.id, project);
  }

  seedGroup(group: { id: string; projectId: string; name: string }): void {
    this.groups.set(group.id, group);
  }

  seedMember(member: GroupMember): void {
    this.members.push(member);
  }

  seedInstructor(projectId: string, userId: string): void {
    this.instructors.add(`${projectId}:${userId}`);
  }

  async getGroupContext(groupId: string): Promise<GroupContext | null> {
    const group = this.groups.get(groupId);
    if (!group) return null;
    const project = this.projects.get(group.projectId);
    if (!project) return null;
    return { group, project };
  }

  async listActiveMembers(groupId: string): Promise<GroupMember[]> {
    return this.members.filter((m) => m.groupId === groupId && m.status === 'ACTIVE');
  }

  async getMember(userId: string, groupId: string): Promise<GroupMember | null> {
    return (
      this.members.find(
        (m) => m.groupId === groupId && m.userId === userId && m.status === 'ACTIVE',
      ) ?? null
    );
  }

  async getMemberById(memberId: string, groupId: string): Promise<GroupMember | null> {
    return this.members.find((m) => m.id === memberId && m.groupId === groupId) ?? null;
  }

  async isLeader(userId: string, groupId: string): Promise<boolean> {
    const member = await this.getMember(userId, groupId);
    return member !== null && member.isLeader;
  }

  async isInstructorOf(userId: string, projectId: string): Promise<boolean> {
    return this.instructors.has(`${projectId}:${userId}`);
  }

  async getGroupDetail(groupId: string, viewerId: string): Promise<GroupDetail> {
    const ctx = await this.getGroupContext(groupId);
    if (!ctx) throw new Error('Group not found');
    const member = await this.getMember(viewerId, groupId);
    return {
      id: ctx.group.id,
      name: ctx.group.name,
      project: ctx.project,
      members: await this.listActiveMembers(groupId),
      currentUserIsLeader: member?.isLeader ?? false,
    };
  }

  async listGroupsForUser(userId: string): Promise<UserGroupSummary[]> {
    return this.members
      .filter((m) => m.userId === userId && m.status === 'ACTIVE')
      .map((m) => {
        const group = this.groups.get(m.groupId)!;
        const project = this.projects.get(group.projectId)!;
        return {
          groupId: group.id,
          groupName: group.name,
          projectId: project.id,
          projectName: project.name,
          projectStartDate: project.startDate,
          projectEndDate: project.endDate,
          projectStatus: project.status,
          isLeader: m.isLeader,
        };
      });
  }
}
