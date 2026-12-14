import { Prisma, type PrismaClient } from '../../../generated/prisma/client.js';
import {
  AlreadyInGroupError,
  GroupNameTakenError,
  type ActiveMember,
  type CreatedGroup,
  type GroupSummary,
  type GroupAccess,
  type GroupingState,
  type ProjectPeriod,
} from '../domain/Group.js';

export interface IGroupRepository {
  /** @returns null when the Project does not exist or the user has not joined it */
  findGroupingStateForMember(projectId: string, userId: string): Promise<GroupingState | null>;
  /** @returns null when the Group does not exist or the user is neither an active member nor an Instructor of its Project */
  findGroupAccess(groupId: string, userId: string): Promise<GroupAccess | null>;
  /**
   * @throws AlreadyInGroupError when the user is an active member of a Group in this Project
   * @throws GroupNameTakenError when the Project already has a Group with this name
   */
  createWithLeader(projectId: string, name: string, leaderId: string): Promise<CreatedGroup>;
  listActiveMembers(groupId: string): Promise<ActiveMember[]>;
  listGroupsForInstructor(projectId: string, instructorId: string): Promise<GroupSummary[] | null>;
  listMyGroups(userId: string): Promise<GroupSummary[]>;
  findProjectPeriod(projectId: string): Promise<ProjectPeriod | null>;
}

export class PrismaGroupRepository implements IGroupRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findGroupingStateForMember(
    projectId: string,
    userId: string,
  ): Promise<GroupingState | null> {
    const row = await this.prisma.project_member.findUnique({
      where: { project_id_user_id: { project_id: projectId, user_id: userId } },
      select: { project: { select: { status: true, grouping_locked: true } } },
    });
    return (
      row && {
        status: row.project.status as GroupingState['status'],
        groupingLocked: row.project.grouping_locked,
      }
    );
  }

  async findGroupAccess(groupId: string, userId: string): Promise<GroupAccess | null> {
    const group = await this.prisma.student_group.findUnique({
      where: { id: groupId },
      select: { project_id: true, project: { select: { status: true } } },
    });
    if (!group) return null;
    const base = {
      groupId,
      projectId: group.project_id,
      projectStatus: group.project.status as GroupAccess['projectStatus'],
    };
    const member = await this.prisma.group_member.findFirst({
      where: { group_id: groupId, user_id: userId, status: 'ACTIVE' },
      select: { is_leader: true },
    });
    if (member) return { ...base, role: member.is_leader ? 'LEADER' : 'MEMBER' };
    const instructor = await this.prisma.project_instructor.findUnique({
      where: { project_id_user_id: { project_id: group.project_id, user_id: userId } },
      select: { user_id: true },
    });
    return instructor ? { ...base, role: 'INSTRUCTOR' } : null;
  }

  async createWithLeader(projectId: string, name: string, leaderId: string): Promise<CreatedGroup> {
    const existing = await this.prisma.group_member.findFirst({
      where: { user_id: leaderId, status: 'ACTIVE', student_group: { project_id: projectId } },
      select: { id: true },
    });
    if (existing) throw new AlreadyInGroupError();
    try {
      const group = await this.prisma.student_group.create({
        data: {
          project_id: projectId,
          name,
          group_member: { create: { user_id: leaderId, is_leader: true } },
        },
        select: { id: true, project_id: true, name: true },
      });
      return { id: group.id, projectId: group.project_id, name: group.name, leaderId };
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new GroupNameTakenError(name);
      }
      throw err;
    }
  }

  async listActiveMembers(groupId: string): Promise<ActiveMember[]> {
    const rows = await this.prisma.group_member.findMany({
      where: { group_id: groupId, status: 'ACTIVE' },
      select: { id: true, user_id: true, is_leader: true, app_user: { select: { name: true } } },
      orderBy: [{ is_leader: 'desc' }, { joined_at: 'asc' }],
    });
    return rows.map((m) => ({
      memberId: m.id,
      userId: m.user_id,
      name: m.app_user.name,
      isLeader: m.is_leader,
    }));
  }

  async listGroupsForInstructor(
    projectId: string,
    instructorId: string,
  ): Promise<GroupSummary[] | null> {
    const instructor = await this.prisma.project_instructor.findUnique({
      where: { project_id_user_id: { project_id: projectId, user_id: instructorId } },
      select: { user_id: true },
    });
    if (!instructor) return null;
    const groups = await this.prisma.student_group.findMany({
      where: { project_id: projectId },
      select: { id: true, project_id: true, name: true },
      orderBy: { name: 'asc' },
    });
    return groups.map((group) => ({
      id: group.id,
      projectId: group.project_id,
      name: group.name,
    }));
  }

  async listMyGroups(userId: string): Promise<GroupSummary[]> {
    const memberships = await this.prisma.group_member.findMany({
      where: { user_id: userId, status: 'ACTIVE' },
      select: {
        student_group: { select: { id: true, project_id: true, name: true } },
      },
      orderBy: { joined_at: 'asc' },
    });
    return memberships.map(({ student_group: group }) => ({
      id: group.id,
      projectId: group.project_id,
      name: group.name,
    }));
  }

  async findProjectPeriod(projectId: string): Promise<ProjectPeriod | null> {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { start_date: true, end_date: true },
    });
    return project && { startDate: project.start_date, endDate: project.end_date };
  }
}
