import { AppError } from '../../../common/http/errors.js';
import type {
  Group,
  GroupContext,
  GroupMember,
  Project,
  UserGroupSummary,
} from '../domain/Project.js';
import type { IProjectTeamRepository } from '../repository/ProjectTeamRepository.js';

export type { Group, GroupContext, GroupMember, Project, UserGroupSummary };

export type GroupDetail = {
  id: string;
  name: string;
  project: Project;
  members: GroupMember[];
  currentUserIsLeader: boolean;
};

// spec/05-design.md → SS2 Project & Team
export interface IProjectTeamService {
  getGroupContext(groupId: string): Promise<GroupContext | null>;
  listActiveMembers(groupId: string): Promise<GroupMember[]>;
  getMember(userId: string, groupId: string): Promise<GroupMember | null>;
  getMemberById(memberId: string, groupId: string): Promise<GroupMember | null>;
  isLeader(userId: string, groupId: string): Promise<boolean>;
  isInstructorOf(userId: string, projectId: string): Promise<boolean>;
  getGroupDetail(groupId: string, viewerId: string): Promise<GroupDetail>;
  listGroupsForUser(userId: string): Promise<UserGroupSummary[]>;
}

export class ProjectTeamService implements IProjectTeamService {
  constructor(private readonly repo: IProjectTeamRepository) {}

  async getGroupContext(groupId: string): Promise<GroupContext | null> {
    return this.repo.findGroupContext(groupId);
  }

  async listActiveMembers(groupId: string): Promise<GroupMember[]> {
    return this.repo.listActiveMembers(groupId);
  }

  async getMember(userId: string, groupId: string): Promise<GroupMember | null> {
    return this.repo.findMemberByUser(userId, groupId);
  }

  async getMemberById(memberId: string, groupId: string): Promise<GroupMember | null> {
    return this.repo.findMemberById(memberId, groupId);
  }

  async isLeader(userId: string, groupId: string): Promise<boolean> {
    const member = await this.repo.findMemberByUser(userId, groupId);
    return member !== null && member.status === 'ACTIVE' && member.isLeader;
  }

  async isInstructorOf(userId: string, projectId: string): Promise<boolean> {
    return this.repo.isInstructorOf(userId, projectId);
  }

  async getGroupDetail(groupId: string, viewerId: string): Promise<GroupDetail> {
    const context = await this.repo.findGroupContext(groupId);
    if (!context) throw new AppError('NOT_FOUND', 'Group not found');

    const [member, instructor] = await Promise.all([
      this.repo.findMemberByUser(viewerId, groupId),
      this.repo.isInstructorOf(viewerId, context.project.id),
    ]);
    if (!member && !instructor) {
      throw new AppError('FORBIDDEN', 'You do not have access to this group');
    }

    const members = await this.repo.listActiveMembers(groupId);
    return {
      id: context.group.id,
      name: context.group.name,
      project: context.project,
      members,
      currentUserIsLeader: member?.isLeader ?? false,
    };
  }

  async listGroupsForUser(userId: string): Promise<UserGroupSummary[]> {
    return this.repo.listGroupsForUser(userId);
  }
}
