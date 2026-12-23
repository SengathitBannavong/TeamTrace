import { Prisma, type PrismaClient } from '../../../generated/prisma/client.js';
import {
  AlreadyInGroupError,
  GroupNameTakenError,
  LeaderTransferRequiredError,
  type ActiveMember,
  type GroupCreation,
  type GroupEdit,
  type GroupSummary,
  type GroupLeaderTransferResult,
  type GroupAccess,
  type GroupingState,
  type MemberProfile,
  type ProjectGroup,
  type UngroupedStudent,
  type ProjectPeriod,
  type ProjectRoster,
  type ReportRoster,
  GroupLeaderTransferConflictError,
  type GroupingLockResult,
  type StudentAssignmentResult,
  type LeaveGroupResult,
  type DeleteGroupResult,
  type Departure,
  type RemoveStudentResult,
} from '../domain/Group.js';
import { lockActiveMembership } from './activeMembership.js';

export interface IGroupRepository {
  /** @returns null when the Project does not exist or the user has not joined it */
  findGroupingStateForMember(projectId: string, userId: string): Promise<GroupingState | null>;
  /** @returns null when the Group does not exist or the user is neither an active member nor an Instructor of its Project */
  findGroupAccess(groupId: string, userId: string): Promise<GroupAccess | null>;
  /**
   * With `movedBy` (an Instructor) a Student in another Group is moved instead of refused.
   * @throws AlreadyInGroupError when the user is an active member of a Group in this Project
   * @throws LeaderTransferRequiredError when the Student to move leads their Group
   * @throws GroupNameTakenError when the Project already has a Group with this name
   */
  createWithLeader(
    projectId: string,
    name: string,
    leaderId: string,
    movedBy?: string,
  ): Promise<GroupCreation>;
  transferLeader(
    groupId: string,
    currentLeaderId: string,
    newLeaderId: string,
  ): Promise<GroupLeaderTransferResult>;
  listActiveMembers(groupId: string): Promise<ActiveMember[]>;
  listGroupsForInstructor(projectId: string, instructorId: string): Promise<GroupSummary[] | null>;
  listMyGroups(userId: string): Promise<GroupSummary[]>;
  /** @returns null when the Project does not exist or the user is neither its Instructor nor a member */
  listProjectGroups(projectId: string, userId: string): Promise<ProjectGroup[] | null>;
  /** null: not an Instructor of the Project. */
  listUngroupedStudents(projectId: string, userId: string): Promise<UngroupedStudent[] | null>;
  findProjectPeriod(projectId: string): Promise<ProjectPeriod | null>;
  findRoster(projectId: string): Promise<ProjectRoster | null>;
  findReportRoster(projectId: string): Promise<ReportRoster | null>;
  findMemberProfile(memberId: string): Promise<MemberProfile | null>;
  setFreeRider(memberId: string, value: boolean): Promise<void>;
  setGroupingLock(projectId: string, actorId: string, locked: boolean): Promise<GroupingLockResult>;
  assignStudent(
    projectId: string,
    actorId: string,
    userId: string,
    targetGroupId: string,
  ): Promise<StudentAssignmentResult>;
  leaveGroup(groupId: string, actorId: string): Promise<LeaveGroupResult>;
  /** UC23: allowed after the lock and whatever the Group size. */
  removeStudent(projectId: string, actorId: string, userId: string): Promise<RemoveStudentResult>;
  /** @throws GroupNameTakenError when the Project already has a Group with this name */
  update(groupId: string, edit: GroupEdit): Promise<void>;
  /** Deletes the Group with its data unless someone besides the Leader is an active member. */
  deleteIfAlone(groupId: string, leaderId: string): Promise<DeleteGroupResult>;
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
      select: {
        project_id: true,
        project: { select: { status: true, grouping_locked: true } },
      },
    });
    if (!group) return null;
    const base = {
      groupId,
      projectId: group.project_id,
      projectStatus: group.project.status as GroupAccess['projectStatus'],
      groupingLocked: group.project.grouping_locked,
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

  async createWithLeader(
    projectId: string,
    name: string,
    leaderId: string,
    movedBy?: string,
  ): Promise<GroupCreation> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const source = await lockActiveMembership(tx, projectId, leaderId);
        if (source && !movedBy) throw new AlreadyInGroupError();
        if (source?.is_leader) throw new LeaderTransferRequiredError();
        const departure =
          source && movedBy ? await this.depart(tx, source, movedBy, new Date()) : null;
        await this.cancelPendingRequests(tx, projectId, leaderId);
        const group = await tx.student_group.create({
          data: {
            project_id: projectId,
            name,
            group_member: { create: { user_id: leaderId, is_leader: true } },
          },
          select: { id: true, name: true },
        });
        return { group: { ...group, projectId, leaderId }, departure };
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new GroupNameTakenError(name);
      }
      throw err;
    }
  }

  async transferLeader(
    groupId: string,
    currentLeaderId: string,
    newLeaderId: string,
  ): Promise<GroupLeaderTransferResult> {
    return this.prisma.$transaction(async (tx) => {
      const newLeader = await tx.group_member.findFirst({
        where: {
          group_id: groupId,
          user_id: newLeaderId,
          status: 'ACTIVE',
          is_leader: false,
        },
        select: { id: true },
      });
      if (!newLeader) return 'NOT_MEMBER';

      const outgoing = await tx.group_member.updateMany({
        where: {
          group_id: groupId,
          user_id: currentLeaderId,
          status: 'ACTIVE',
          is_leader: true,
        },
        data: { is_leader: false },
      });
      if (outgoing.count !== 1) return 'LEADER_CHANGED';

      const incoming = await tx.group_member.updateMany({
        where: {
          id: newLeader.id,
          group_id: groupId,
          user_id: newLeaderId,
          status: 'ACTIVE',
          is_leader: false,
        },
        data: { is_leader: true },
      });
      if (incoming.count !== 1) throw new GroupLeaderTransferConflictError();

      return 'TRANSFERRED';
    });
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

  async listProjectGroups(projectId: string, userId: string): Promise<ProjectGroup[] | null> {
    const [instructor, member] = await Promise.all([
      this.prisma.project_instructor.findUnique({
        where: { project_id_user_id: { project_id: projectId, user_id: userId } },
        select: { user_id: true },
      }),
      this.prisma.project_member.findUnique({
        where: { project_id_user_id: { project_id: projectId, user_id: userId } },
        select: { user_id: true },
      }),
    ]);
    if (!instructor && !member) return null;
    const groups = await this.prisma.student_group.findMany({
      where: { project_id: projectId },
      select: { id: true, name: true, topic: true, description: true, document_url: true },
      orderBy: { name: 'asc' },
    });
    // Queried apart: the pulled schema models group_member as one-to-one on student_group.
    const rows = await this.prisma.group_member.findMany({
      where: { student_group: { project_id: projectId }, status: 'ACTIVE' },
      select: {
        id: true,
        group_id: true,
        user_id: true,
        is_leader: true,
        app_user: { select: { name: true, student_code: true } },
      },
    });
    const pending = await this.prisma.join_request.findMany({
      where: { student_group: { project_id: projectId }, user_id: userId, status: 'PENDING' },
      select: { id: true, group_id: true },
    });
    return groups.map((g) => {
      const myRequest = pending.find((r) => r.group_id === g.id);
      const members = rows
        .filter((m) => m.group_id === g.id)
        .map((m) => ({
          userId: m.user_id,
          name: m.app_user.name,
          isLeader: m.is_leader,
          ...(instructor && { memberId: m.id, studentCode: m.app_user.student_code }),
        }))
        .sort((a, b) => Number(b.isLeader) - Number(a.isLeader) || a.name.localeCompare(b.name));
      return {
        id: g.id,
        name: g.name,
        topic: g.topic,
        description: g.description,
        documentUrl: g.document_url,
        leaderId: members.find((m) => m.isLeader)?.userId ?? '',
        members,
        ...(myRequest && { myRequestId: myRequest.id }),
      };
    });
  }

  async listUngroupedStudents(
    projectId: string,
    userId: string,
  ): Promise<UngroupedStudent[] | null> {
    const instructor = await this.prisma.project_instructor.findUnique({
      where: { project_id_user_id: { project_id: projectId, user_id: userId } },
      select: { user_id: true },
    });
    if (!instructor) return null;
    const grouped = await this.prisma.group_member.findMany({
      where: { student_group: { project_id: projectId }, status: 'ACTIVE' },
      select: { user_id: true },
    });
    const rows = await this.prisma.project_member.findMany({
      where: { project_id: projectId, user_id: { notIn: grouped.map((m) => m.user_id) } },
      select: { user_id: true, app_user: { select: { name: true, student_code: true } } },
      orderBy: { app_user: { name: 'asc' } },
    });
    return rows.map((row) => ({
      userId: row.user_id,
      name: row.app_user.name,
      studentCode: row.app_user.student_code,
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

  async setFreeRider(memberId: string, value: boolean): Promise<void> {
    await this.prisma.group_member.update({
      where: { id: memberId },
      data: { is_free_rider: value },
    });
  }

  async findMemberProfile(memberId: string): Promise<MemberProfile | null> {
    const row = await this.prisma.group_member.findUnique({
      where: { id: memberId },
      select: {
        id: true,
        user_id: true,
        is_leader: true,
        status: true,
        joined_at: true,
        left_at: true,
        app_user: { select: { name: true, email: true, student_code: true } },
        student_group: { select: { id: true, name: true, project_id: true } },
      },
    });
    if (!row) return null;
    return {
      memberId: row.id,
      userId: row.user_id,
      name: row.app_user.name,
      email: row.app_user.email,
      studentCode: row.app_user.student_code,
      groupId: row.student_group.id,
      groupName: row.student_group.name,
      projectId: row.student_group.project_id,
      isLeader: row.is_leader,
      status: row.status as MemberProfile['status'],
      joinedAt: row.joined_at,
      leftAt: row.left_at,
    };
  }

  async findRoster(projectId: string): Promise<ProjectRoster | null> {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: {
        status: true,
        start_date: true,
        project_instructor: { select: { user_id: true } },
        student_group: { select: { id: true } },
      },
    });
    if (!project) return null;
    // Queried apart: the pulled schema models group_member as one-to-one on student_group.
    const members = await this.prisma.group_member.findMany({
      where: { student_group: { project_id: projectId } },
      select: { id: true, group_id: true, user_id: true, status: true },
    });
    return {
      status: project.status as ProjectRoster['status'],
      startDate: project.start_date,
      instructorUserIds: project.project_instructor.map((i) => i.user_id),
      groups: project.student_group.map((g) => ({
        groupId: g.id,
        members: members
          .filter((m) => m.group_id === g.id)
          .map((m) => ({
            memberId: m.id,
            userId: m.user_id,
            status: m.status as 'ACTIVE' | 'LEFT',
          })),
      })),
    };
  }

  async findReportRoster(projectId: string): Promise<ReportRoster | null> {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: {
        name: true,
        start_date: true,
        end_date: true,
        project_instructor: { select: { user_id: true } },
        student_group: { select: { id: true, name: true }, orderBy: { name: 'asc' } },
      },
    });
    if (!project) return null;
    const members = await this.prisma.group_member.findMany({
      where: { student_group: { project_id: projectId } },
      select: {
        id: true,
        group_id: true,
        user_id: true,
        is_leader: true,
        status: true,
        app_user: { select: { name: true, student_code: true } },
      },
      orderBy: { app_user: { name: 'asc' } },
    });
    return {
      projectId,
      projectName: project.name,
      startDate: project.start_date,
      endDate: project.end_date,
      instructorUserIds: project.project_instructor.map((i) => i.user_id),
      groups: project.student_group.map((g) => ({
        groupId: g.id,
        name: g.name,
        members: members
          .filter((m) => m.group_id === g.id)
          .map((m) => ({
            memberId: m.id,
            userId: m.user_id,
            name: m.app_user.name,
            studentCode: m.app_user.student_code,
            isLeader: m.is_leader,
            status: m.status as 'ACTIVE' | 'LEFT',
          })),
      })),
    };
  }

  async findProjectPeriod(projectId: string): Promise<ProjectPeriod | null> {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { start_date: true, end_date: true },
    });
    return project && { startDate: project.start_date, endDate: project.end_date };
  }

  async setGroupingLock(
    projectId: string,
    actorId: string,
    locked: boolean,
  ): Promise<GroupingLockResult> {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: { status: true, project_instructor: { where: { user_id: actorId } } },
    });
    if (!project) return 'NOT_FOUND';
    if (project.project_instructor.length === 0) return 'FORBIDDEN';
    if (project.status === 'CLOSED') return 'PROJECT_CLOSED';
    await this.prisma.project.update({
      where: { id: projectId },
      data: { grouping_locked: locked },
    });
    return 'UPDATED';
  }

  async assignStudent(
    projectId: string,
    actorId: string,
    userId: string,
    targetGroupId: string,
  ): Promise<StudentAssignmentResult> {
    return this.prisma.$transaction(async (tx) => {
      const project = await tx.project.findUnique({
        where: { id: projectId },
        select: {
          status: true,
          project_instructor: { where: { user_id: actorId } },
          project_member: { where: { user_id: userId } },
        },
      });
      if (!project) return 'NOT_FOUND';
      if (project.project_instructor.length === 0) return 'FORBIDDEN';
      if (project.status === 'CLOSED') return 'PROJECT_CLOSED';
      if (project.project_member.length === 0) return 'NOT_FOUND';

      const target = await tx.student_group.findUnique({
        where: { id: targetGroupId },
        select: { id: true, project_id: true },
      });
      if (!target) return 'NOT_FOUND';
      if (target.project_id !== projectId) return 'CROSS_PROJECT';

      const source = await lockActiveMembership(tx, projectId, userId);
      if (source?.group_id === targetGroupId) return 'SAME_GROUP';
      if (source?.is_leader) return 'LEADER_TRANSFER_REQUIRED';

      const now = new Date();
      const departure = source ? await this.depart(tx, source, actorId, now) : null;

      await tx.group_member.create({
        data: {
          group_id: targetGroupId,
          user_id: userId,
          is_leader: false,
          status: 'ACTIVE',
          joined_at: now,
        },
      });
      await this.cancelPendingRequests(tx, projectId, userId);
      return { departure };
    });
  }

  async leaveGroup(groupId: string, actorId: string): Promise<LeaveGroupResult> {
    return this.prisma.$transaction(async (tx) => {
      const member = await tx.group_member.findFirst({
        where: { group_id: groupId, user_id: actorId, status: 'ACTIVE' },
        include: { student_group: { include: { project: true } } },
      });
      if (!member) return 'NOT_MEMBER';
      if (member.student_group.project.status === 'CLOSED') return 'PROJECT_CLOSED';
      if (member.student_group.project.grouping_locked) return 'GROUPING_LOCKED';
      if (member.is_leader) return 'FORBIDDEN';

      const projectMember = await tx.project_member.findUnique({
        where: {
          project_id_user_id: {
            project_id: member.student_group.project_id,
            user_id: actorId,
          },
        },
        select: { user_id: true },
      });
      if (!projectMember) return 'NOT_MEMBER';

      await tx.join_request.updateMany({
        where: {
          user_id: actorId,
          status: 'PENDING',
          student_group: { project_id: member.student_group.project_id },
        },
        data: { status: 'CANCELLED' },
      });
      return { departure: await this.depart(tx, member, actorId, new Date()) };
    });
  }

  async removeStudent(
    projectId: string,
    actorId: string,
    userId: string,
  ): Promise<RemoveStudentResult> {
    return this.prisma.$transaction(async (tx) => {
      const project = await tx.project.findUnique({
        where: { id: projectId },
        select: { status: true, project_instructor: { where: { user_id: actorId } } },
      });
      if (!project) return 'NOT_FOUND';
      if (project.project_instructor.length === 0) return 'FORBIDDEN';
      if (project.status === 'CLOSED') return 'PROJECT_CLOSED';
      const member = await tx.group_member.findFirst({
        where: { user_id: userId, status: 'ACTIVE', student_group: { project_id: projectId } },
        select: { id: true, group_id: true, is_leader: true },
      });
      if (!member) return 'NOT_FOUND';
      if (member.is_leader) return 'LEADER_TRANSFER_REQUIRED';
      return { departure: await this.depart(tx, member, actorId, new Date()) };
    });
  }

  async update(groupId: string, { documentUrl, ...edit }: GroupEdit): Promise<void> {
    try {
      await this.prisma.student_group.update({
        where: { id: groupId },
        data: { ...edit, document_url: documentUrl },
      });
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new GroupNameTakenError(edit.name ?? '');
      }
      throw err;
    }
  }

  async deleteIfAlone(groupId: string, leaderId: string): Promise<DeleteGroupResult> {
    // One statement, so a Student approved at the same moment is not deleted with the Group.
    const count = await this.prisma.$executeRaw`
      DELETE FROM student_group g
      WHERE g.id = ${groupId}::uuid
        AND NOT EXISTS (
          SELECT 1 FROM group_member m
          WHERE m.group_id = g.id AND m.status = 'ACTIVE' AND m.user_id <> ${leaderId}::uuid
        )
    `;
    return count === 1 ? 'DELETED' : 'NOT_EMPTY';
  }

  // A request left pending would ask a Group Leader to approve someone who already has a Group.
  private async cancelPendingRequests(
    tx: Prisma.TransactionClient,
    projectId: string,
    userId: string,
  ): Promise<void> {
    await tx.join_request.updateMany({
      where: { user_id: userId, status: 'PENDING', student_group: { project_id: projectId } },
      data: { status: 'CANCELLED' },
    });
  }

  // BR-05, BR-32: history stays as LEFT; unfinished Tasks go to the Leader, back to To Do (FR13 logs it).
  private async depart(
    tx: Prisma.TransactionClient,
    member: { id: string; group_id: string },
    actorId: string,
    now: Date,
  ): Promise<Departure> {
    const { app_user: student } = await tx.group_member.update({
      where: { id: member.id },
      data: { status: 'LEFT', left_at: now, is_free_rider: false },
      select: { app_user: { select: { name: true } } },
    });
    const leader = await tx.group_member.findFirst({
      where: { group_id: member.group_id, status: 'ACTIVE', is_leader: true },
      select: { id: true, user_id: true },
    });
    const unfinished = leader
      ? await tx.task.findMany({
          where: {
            assignee_member_id: member.id,
            status: { in: ['TODO', 'IN_PROGRESS', 'IN_REVIEW'] },
          },
          select: { id: true, status: true },
        })
      : [];
    if (leader && unfinished.length > 0) {
      await tx.task.updateMany({
        where: { id: { in: unfinished.map((task) => task.id) } },
        data: { assignee_member_id: leader.id, status: 'TODO' },
      });
      await tx.task_status_log.createMany({
        data: unfinished
          .filter((task) => task.status !== 'TODO')
          .map((task) => ({
            task_id: task.id,
            from_status: task.status,
            to_status: 'TODO',
            actor_id: actorId,
            changed_at: now,
          })),
      });
    }
    return {
      groupId: member.group_id,
      studentName: student.name,
      leaderUserId: leader?.user_id ?? null,
      movedTasks: unfinished.length,
    };
  }
}
