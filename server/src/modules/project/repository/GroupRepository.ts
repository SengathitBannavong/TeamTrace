import { Prisma, type PrismaClient } from '../../../generated/prisma/client.js';
import {
  AlreadyInGroupError,
  GroupNameTakenError,
  type CreatedGroup,
  type GroupingState,
} from '../domain/Group.js';

export interface IGroupRepository {
  /** @returns null when the Project does not exist or the user has not joined it */
  findGroupingStateForMember(projectId: string, userId: string): Promise<GroupingState | null>;
  /**
   * @throws AlreadyInGroupError when the user is an active member of a Group in this Project
   * @throws GroupNameTakenError when the Project already has a Group with this name
   */
  createWithLeader(projectId: string, name: string, leaderId: string): Promise<CreatedGroup>;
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
}
