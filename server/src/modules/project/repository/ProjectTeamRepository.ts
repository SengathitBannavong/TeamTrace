import type { PrismaClient } from '../../../common/persistence/prisma.js';
import type {
  Group,
  GroupContext,
  GroupMember,
  GroupMemberStatus,
  Project,
  ProjectStatus,
  UserGroupSummary,
} from '../domain/Project.js';

export interface IProjectTeamRepository {
  findGroupContext(groupId: string): Promise<GroupContext | null>;
  listActiveMembers(groupId: string): Promise<GroupMember[]>;
  findMemberByUser(userId: string, groupId: string): Promise<GroupMember | null>;
  findMemberById(memberId: string, groupId: string): Promise<GroupMember | null>;
  isInstructorOf(userId: string, projectId: string): Promise<boolean>;
  listGroupsForUser(userId: string): Promise<UserGroupSummary[]>;
}

const toProject = (row: {
  id: string;
  name: string;
  start_date: Date;
  end_date: Date;
  status: string;
}): Project => ({
  id: row.id,
  name: row.name,
  startDate: row.start_date,
  endDate: row.end_date,
  status: row.status as ProjectStatus,
});

const toGroup = (row: { id: string; project_id: string; name: string }): Group => ({
  id: row.id,
  projectId: row.project_id,
  name: row.name,
});

const toMember = (row: {
  id: string;
  group_id: string;
  user_id: string;
  is_leader: boolean;
  status: string;
  joined_at: Date;
  app_user: { name: string; email: string };
}): GroupMember => ({
  id: row.id,
  groupId: row.group_id,
  userId: row.user_id,
  name: row.app_user.name,
  email: row.app_user.email,
  isLeader: row.is_leader,
  status: row.status as GroupMemberStatus,
  joinedAt: row.joined_at,
});

export class PrismaProjectTeamRepository implements IProjectTeamRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findGroupContext(groupId: string): Promise<GroupContext | null> {
    const row = await this.prisma.student_group.findUnique({
      where: { id: groupId },
      include: { project: true },
    });
    if (!row) return null;
    return { group: toGroup(row), project: toProject(row.project) };
  }

  async listActiveMembers(groupId: string): Promise<GroupMember[]> {
    const rows = await this.prisma.group_member.findMany({
      where: { group_id: groupId, status: 'ACTIVE' },
      include: { app_user: { select: { name: true, email: true } } },
      orderBy: [{ is_leader: 'desc' }, { joined_at: 'asc' }],
    });
    return rows.map(toMember);
  }

  async findMemberByUser(userId: string, groupId: string): Promise<GroupMember | null> {
    const row = await this.prisma.group_member.findFirst({
      where: { group_id: groupId, user_id: userId, status: 'ACTIVE' },
      include: { app_user: { select: { name: true, email: true } } },
    });
    return row ? toMember(row) : null;
  }

  async findMemberById(memberId: string, groupId: string): Promise<GroupMember | null> {
    const row = await this.prisma.group_member.findFirst({
      where: { id: memberId, group_id: groupId },
      include: { app_user: { select: { name: true, email: true } } },
    });
    return row ? toMember(row) : null;
  }

  async isInstructorOf(userId: string, projectId: string): Promise<boolean> {
    const row = await this.prisma.project_instructor.findUnique({
      where: { project_id_user_id: { project_id: projectId, user_id: userId } },
      select: { user_id: true },
    });
    return row !== null;
  }

  async listGroupsForUser(userId: string): Promise<UserGroupSummary[]> {
    const rows = await this.prisma.group_member.findMany({
      where: { user_id: userId, status: 'ACTIVE' },
      include: { student_group: { include: { project: true } } },
      orderBy: { joined_at: 'desc' },
    });
    return rows.map((row) => ({
      groupId: row.student_group.id,
      groupName: row.student_group.name,
      projectId: row.student_group.project.id,
      projectName: row.student_group.project.name,
      projectStartDate: row.student_group.project.start_date,
      projectEndDate: row.student_group.project.end_date,
      projectStatus: row.student_group.project.status as ProjectStatus,
      isLeader: row.is_leader,
    }));
  }
}
