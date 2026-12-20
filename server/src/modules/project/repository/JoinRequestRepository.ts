import type { PrismaClient } from '../../../common/persistence/prisma.js';
import type {
  GroupContextForJoin,
  JoinRequestListItem,
  JoinRequestRecord,
} from '../domain/JoinRequest.js';

export interface IJoinRequestRepository {
  getGroupContext(groupId: string, actorUserId: string): Promise<GroupContextForJoin | null>;
  findPendingByGroupAndUser(groupId: string, userId: string): Promise<JoinRequestRecord | null>;
  createPending(groupId: string, userId: string): Promise<JoinRequestRecord>;
  listByGroup(groupId: string): Promise<JoinRequestListItem[]>;
  findById(requestId: string): Promise<JoinRequestRecord | null>;
  cancelPending(requestId: string, actorUserId: string): Promise<JoinRequestRecord>;
  approveRequest(
    requestId: string,
    groupId: string,
    userId: string,
    decidedBy: string,
  ): Promise<JoinRequestRecord>;
  rejectRequest(requestId: string, decidedBy: string): Promise<JoinRequestRecord>;
}

export class PrismaJoinRequestRepository implements IJoinRequestRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async getGroupContext(groupId: string, actorUserId: string): Promise<GroupContextForJoin | null> {
    const group = await this.prisma.student_group.findUnique({
      where: { id: groupId },
      include: { project: true },
    });
    if (!group) return null;

    const [projectMember, activeMembers, activeProjectGroupMember] = await Promise.all([
      this.prisma.project_member.findUnique({
        where: {
          project_id_user_id: {
            project_id: group.project_id,
            user_id: actorUserId,
          },
        },
      }),
      this.prisma.group_member.findMany({
        where: { group_id: groupId, status: 'ACTIVE' },
      }),
      this.prisma.group_member.findFirst({
        where: {
          user_id: actorUserId,
          status: 'ACTIVE',
          student_group: { project_id: group.project_id },
        },
      }),
    ]);

    const activeActorMember = activeMembers.find((member) => member.user_id === actorUserId);

    return {
      groupId: group.id,
      groupName: group.name,
      projectId: group.project_id,
      projectStatus: group.project.status === 'ACTIVE' ? 'ACTIVE' : 'CLOSED',
      groupingLocked: group.project.grouping_locked,
      maxGroupSize: group.project.max_group_size,
      activeMemberCount: activeMembers.length,
      isActiveProjectMember: Boolean(projectMember),
      isActiveGroupMember: Boolean(activeActorMember),
      isActiveInProjectGroup: Boolean(activeProjectGroupMember),
      isGroupLeader: Boolean(activeActorMember?.is_leader),
    };
  }

  async findPendingByGroupAndUser(
    groupId: string,
    userId: string,
  ): Promise<JoinRequestRecord | null> {
    const row = await this.prisma.join_request.findFirst({
      where: { group_id: groupId, user_id: userId, status: 'PENDING' },
    });
    return row ? this.toRecord(row) : null;
  }

  async createPending(groupId: string, userId: string): Promise<JoinRequestRecord> {
    const row = await this.prisma.join_request.create({
      data: { group_id: groupId, user_id: userId, status: 'PENDING' },
    });
    return this.toRecord(row);
  }

  async listByGroup(groupId: string): Promise<JoinRequestListItem[]> {
    const rows = await this.prisma.join_request.findMany({
      where: { group_id: groupId },
      orderBy: { created_at: 'desc' },
      include: { app_user_join_request_user_idToapp_user: { select: { name: true } } },
    });
    return rows.map((row) => ({
      ...this.toRecord(row),
      userName: row.app_user_join_request_user_idToapp_user.name,
    }));
  }

  async findById(requestId: string): Promise<JoinRequestRecord | null> {
    const row = await this.prisma.join_request.findUnique({ where: { id: requestId } });
    return row ? this.toRecord(row) : null;
  }

  async cancelPending(requestId: string, _actorUserId: string): Promise<JoinRequestRecord> {
    const row = await this.prisma.join_request.update({
      where: { id: requestId },
      data: { status: 'CANCELLED', decided_at: null, decided_by: null },
    });
    return this.toRecord(row);
  }

  async approveRequest(
    requestId: string,
    groupId: string,
    userId: string,
    decidedBy: string,
  ): Promise<JoinRequestRecord> {
    const now = new Date();
    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.group_member.create({
        data: {
          group_id: groupId,
          user_id: userId,
          is_leader: false,
          status: 'ACTIVE',
          joined_at: now,
        },
      });
      return tx.join_request.update({
        where: { id: requestId },
        data: { status: 'APPROVED', decided_by: decidedBy, decided_at: now },
      });
    });
    return this.toRecord(updated);
  }

  async rejectRequest(requestId: string, decidedBy: string): Promise<JoinRequestRecord> {
    const row = await this.prisma.join_request.update({
      where: { id: requestId },
      data: { status: 'REJECTED', decided_by: decidedBy, decided_at: new Date() },
    });
    return this.toRecord(row);
  }

  private toRecord(row: {
    id: string;
    group_id: string;
    user_id: string;
    status: string;
    decided_by: string | null;
    decided_at: Date | null;
    created_at: Date;
  }): JoinRequestRecord {
    return {
      id: row.id,
      groupId: row.group_id,
      userId: row.user_id,
      status: row.status as JoinRequestRecord['status'],
      decidedBy: row.decided_by,
      decidedAt: row.decided_at,
      createdAt: row.created_at,
    };
  }
}
