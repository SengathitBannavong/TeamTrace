import {
  AlreadyInGroupError,
  type GroupLeaderTransferResult,
  GroupNameTakenError,
  LeaderTransferRequiredError,
  type ActiveMember,
  type GroupCreation,
  type GroupEdit,
  type GroupInfo,
  type GroupSummary,
  type GroupAccess,
  type GroupingState,
  type MemberProfile,
  type ProjectGroup,
  type UngroupedStudent,
  type ProjectPeriod,
  type ProjectRoster,
  type ReportRoster,
  type GroupingLockResult,
  type StudentAssignmentResult,
  type LeaveGroupResult,
  type DeleteGroupResult,
  type Departure,
  type RemoveStudentResult,
} from '../domain/Group.js';
import type { IGroupRepository } from '../repository/GroupRepository.js';

type StoredProject = GroupingState & {
  id: string;
  memberIds: string[];
  instructorIds?: string[];
  period?: ProjectPeriod;
};
type StoredMember = {
  groupId: string;
  userId: string;
  isLeader: boolean;
  active: boolean;
  id?: string;
  name?: string;
  status?: 'ACTIVE' | 'LEFT';
  joinedAt?: Date;
  leftAt?: Date;
};

export class InMemoryGroupRepository implements IGroupRepository {
  readonly projects: StoredProject[] = [];
  readonly groups: ({ id: string; projectId: string; name: string } & Partial<GroupInfo>)[] = [];
  readonly members: StoredMember[] = [];
  readonly pendingRequests: { id: string; groupId: string; userId: string }[] = [];

  async findGroupingStateForMember(
    projectId: string,
    userId: string,
  ): Promise<GroupingState | null> {
    const project = this.projects.find((p) => p.id === projectId && p.memberIds.includes(userId));
    return project ? { status: project.status, groupingLocked: project.groupingLocked } : null;
  }

  async findGroupAccess(groupId: string, userId: string): Promise<GroupAccess | null> {
    const group = this.groups.find((g) => g.id === groupId);
    const project = this.projects.find((p) => p.id === group?.projectId);
    if (!group || !project) return null;
    const base = {
      groupId,
      projectId: project.id,
      projectStatus: project.status,
      groupingLocked: project.groupingLocked,
    };
    const member = this.members.find(
      (m) => m.groupId === groupId && m.userId === userId && m.active,
    );
    if (member) return { ...base, role: member.isLeader ? 'LEADER' : 'MEMBER' };
    return project.instructorIds?.includes(userId) ? { ...base, role: 'INSTRUCTOR' } : null;
  }

  async createWithLeader(
    projectId: string,
    name: string,
    leaderId: string,
    movedBy?: string,
  ): Promise<GroupCreation> {
    const groupIds = this.groups.filter((g) => g.projectId === projectId).map((g) => g.id);
    const source = this.members.find(
      (m) => m.active && m.userId === leaderId && groupIds.includes(m.groupId),
    );
    if (source && !movedBy) throw new AlreadyInGroupError();
    if (source?.isLeader) throw new LeaderTransferRequiredError();
    if (this.groups.some((g) => g.projectId === projectId && g.name === name)) {
      throw new GroupNameTakenError(name);
    }
    const departure = source ? this.depart(source) : null;
    const group = { id: `group-${this.groups.length + 1}`, projectId, name };
    this.groups.push(group);
    this.members.push({ groupId: group.id, userId: leaderId, isLeader: true, active: true });
    return { group: { ...group, leaderId }, departure };
  }

  async transferLeader(
    groupId: string,
    currentLeaderId: string,
    newLeaderId: string,
  ): Promise<GroupLeaderTransferResult> {
    const outgoing = this.members.find(
      (m) => m.groupId === groupId && m.userId === currentLeaderId && m.active && m.isLeader,
    );
    if (!outgoing) return 'LEADER_CHANGED';

    const incoming = this.members.find(
      (m) => m.groupId === groupId && m.userId === newLeaderId && m.active && !m.isLeader,
    );
    if (!incoming) return 'NOT_MEMBER';

    outgoing.isLeader = false;
    incoming.isLeader = true;
    return 'TRANSFERRED';
  }

  async listActiveMembers(groupId: string): Promise<ActiveMember[]> {
    return this.members
      .filter((m) => m.groupId === groupId && m.active)
      .map((m) => ({
        memberId: m.id ?? `member-${m.userId}`,
        userId: m.userId,
        name: m.name ?? m.userId,
        isLeader: m.isLeader,
      }));
  }

  async listGroupsForInstructor(
    projectId: string,
    instructorId: string,
  ): Promise<GroupSummary[] | null> {
    const project = this.projects.find((p) => p.id === projectId);
    if (!project?.instructorIds?.includes(instructorId)) return null;
    return this.groups
      .filter((group) => group.projectId === projectId)
      .map((group) => ({ ...group }));
  }

  async listMyGroups(userId: string): Promise<GroupSummary[]> {
    const groupIds = new Set(
      this.members
        .filter((member) => member.active && member.userId === userId)
        .map((m) => m.groupId),
    );
    return this.groups.filter((group) => groupIds.has(group.id)).map((group) => ({ ...group }));
  }

  async listProjectGroups(projectId: string, userId: string): Promise<ProjectGroup[] | null> {
    const project = this.projects.find((p) => p.id === projectId);
    if (!project?.memberIds.includes(userId) && !project?.instructorIds?.includes(userId)) {
      return null;
    }
    return this.groups
      .filter((g) => g.projectId === projectId)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((g) => {
        const myRequest = this.pendingRequests.find(
          (r) => r.groupId === g.id && r.userId === userId,
        );
        const members = this.members
          .filter((m) => m.groupId === g.id && m.active)
          .map((m) => ({
            userId: m.userId,
            name: m.name ?? m.userId,
            isLeader: m.isLeader,
            ...(project.instructorIds?.includes(userId) && { memberId: m.id ?? m.userId }),
          }))
          .sort((a, b) => Number(b.isLeader) - Number(a.isLeader) || a.name.localeCompare(b.name));
        return {
          id: g.id,
          name: g.name,
          topic: g.topic ?? null,
          description: g.description ?? null,
          documentUrl: g.documentUrl ?? null,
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
    const project = this.projects.find((p) => p.id === projectId);
    if (!project?.instructorIds?.includes(userId)) return null;
    const groupIds = this.groups.filter((g) => g.projectId === projectId).map((g) => g.id);
    const active = this.members.filter((m) => m.active && groupIds.includes(m.groupId));
    return project.memberIds
      .filter((id) => !active.some((m) => m.userId === id))
      .map((id) => ({ userId: id, name: id }));
  }

  async setFreeRider(): Promise<void> {}

  async findRoster(projectId: string): Promise<ProjectRoster | null> {
    const project = this.projects.find((p) => p.id === projectId);
    if (!project) return null;
    return {
      status: project.status,
      startDate: project.period?.startDate ?? new Date(0),
      instructorUserIds: project.instructorIds ?? [],
      groups: this.groups
        .filter((g) => g.projectId === projectId)
        .map((g) => ({
          groupId: g.id,
          members: this.members
            .filter((m) => m.groupId === g.id)
            .map((m) => ({
              memberId: m.id ?? `member-${m.userId}`,
              userId: m.userId,
              status: m.active ? ('ACTIVE' as const) : ('LEFT' as const),
            })),
        })),
    };
  }

  async findReportRoster(projectId: string): Promise<ReportRoster | null> {
    const project = this.projects.find((p) => p.id === projectId);
    if (!project) return null;
    return {
      projectId,
      projectName: projectId,
      startDate: project.period?.startDate ?? new Date(0),
      endDate: project.period?.endDate ?? new Date(0),
      instructorUserIds: project.instructorIds ?? [],
      groups: this.groups
        .filter((g) => g.projectId === projectId)
        .map((g) => ({
          groupId: g.id,
          name: g.name,
          members: this.members
            .filter((m) => m.groupId === g.id)
            .map((m) => ({
              memberId: m.id ?? `member-${m.userId}`,
              userId: m.userId,
              name: m.name ?? m.userId,
              isLeader: m.isLeader,
              status: m.active ? ('ACTIVE' as const) : ('LEFT' as const),
            })),
        })),
    };
  }

  async findMemberProfile(memberId: string): Promise<MemberProfile | null> {
    const member = this.members.find((m) => (m.id ?? `member-${m.userId}`) === memberId);
    const group = this.groups.find((g) => g.id === member?.groupId);
    if (!member || !group) return null;
    return {
      memberId,
      userId: member.userId,
      name: member.name ?? member.userId,
      email: `${member.userId}@example.com`,
      groupId: group.id,
      groupName: group.name,
      projectId: group.projectId,
      isLeader: member.isLeader,
      status: member.active ? 'ACTIVE' : 'LEFT',
      joinedAt: member.joinedAt ?? new Date(0),
      leftAt: member.leftAt ?? null,
    };
  }

  async findProjectPeriod(projectId: string): Promise<ProjectPeriod | null> {
    return this.projects.find((p) => p.id === projectId)?.period ?? null;
  }

  async setGroupingLock(
    projectId: string,
    actorId: string,
    locked: boolean,
  ): Promise<GroupingLockResult> {
    const project = this.projects.find((p) => p.id === projectId);
    if (!project) return 'NOT_FOUND';
    if (!project.instructorIds?.includes(actorId)) return 'FORBIDDEN';
    if (project.status === 'CLOSED') return 'PROJECT_CLOSED';
    project.groupingLocked = locked;
    return 'UPDATED';
  }

  async assignStudent(
    projectId: string,
    actorId: string,
    userId: string,
    targetGroupId: string,
  ): Promise<StudentAssignmentResult> {
    const project = this.projects.find((p) => p.id === projectId);
    if (!project) return 'NOT_FOUND';
    if (!project.instructorIds?.includes(actorId)) return 'FORBIDDEN';
    if (project.status === 'CLOSED') return 'PROJECT_CLOSED';
    if (!project.memberIds.includes(userId)) return 'NOT_FOUND';

    const target = this.groups.find((g) => g.id === targetGroupId);
    if (!target) return 'NOT_FOUND';
    if (target.projectId !== projectId) return 'CROSS_PROJECT';

    const source = this.members.find(
      (m) =>
        m.active &&
        m.userId === userId &&
        this.groups.some((g) => g.id === m.groupId && g.projectId === projectId),
    );
    if (source?.groupId === targetGroupId) return 'SAME_GROUP';
    if (source?.isLeader) return 'LEADER_TRANSFER_REQUIRED';
    const departure = source ? this.depart(source) : null;

    this.members.push({
      groupId: targetGroupId,
      userId,
      isLeader: false,
      active: true,
      status: 'ACTIVE',
      joinedAt: new Date(),
    });
    return { departure };
  }

  async leaveGroup(groupId: string, actorId: string): Promise<LeaveGroupResult> {
    const member = this.members.find(
      (m) => m.groupId === groupId && m.userId === actorId && m.active,
    );
    if (!member) return 'NOT_MEMBER';
    const group = this.groups.find((g) => g.id === groupId);
    const project = this.projects.find((p) => p.id === group?.projectId);
    if (!project?.memberIds.includes(actorId)) return 'NOT_MEMBER';
    if (project?.status === 'CLOSED') return 'PROJECT_CLOSED';
    if (project?.groupingLocked) return 'GROUPING_LOCKED';
    if (member.isLeader) return 'FORBIDDEN';
    return { departure: this.depart(member) };
  }

  async removeStudent(
    projectId: string,
    actorId: string,
    userId: string,
  ): Promise<RemoveStudentResult> {
    const project = this.projects.find((p) => p.id === projectId);
    if (!project) return 'NOT_FOUND';
    if (!project.instructorIds?.includes(actorId)) return 'FORBIDDEN';
    if (project.status === 'CLOSED') return 'PROJECT_CLOSED';
    const member = this.members.find(
      (m) =>
        m.active &&
        m.userId === userId &&
        this.groups.some((g) => g.id === m.groupId && g.projectId === projectId),
    );
    if (!member) return 'NOT_FOUND';
    if (member.isLeader) return 'LEADER_TRANSFER_REQUIRED';
    return { departure: this.depart(member) };
  }

  async update(groupId: string, edit: GroupEdit): Promise<void> {
    const group = this.groups.find((g) => g.id === groupId)!;
    if (
      this.groups.some(
        (g) => g !== group && g.projectId === group.projectId && g.name === edit.name,
      )
    ) {
      throw new GroupNameTakenError(edit.name!);
    }
    Object.assign(group, edit);
  }

  async deleteIfAlone(groupId: string, leaderId: string): Promise<DeleteGroupResult> {
    if (this.members.some((m) => m.groupId === groupId && m.active && m.userId !== leaderId)) {
      return 'NOT_EMPTY';
    }
    this.groups.splice(
      this.groups.findIndex((g) => g.id === groupId),
      1,
    );
    return 'DELETED';
  }

  /** Unfinished Tasks per user, so the hand-over to the Leader can be tested without the task module. */
  readonly unfinishedTasks = new Map<string, number>();

  private depart(member: StoredMember): Departure {
    member.active = false;
    member.status = 'LEFT';
    member.leftAt = new Date();
    return {
      groupId: member.groupId,
      studentName: member.name ?? member.userId,
      leaderUserId:
        this.members.find((m) => m.groupId === member.groupId && m.active && m.isLeader)?.userId ??
        null,
      movedTasks: this.unfinishedTasks.get(member.userId) ?? 0,
    };
  }

  addProject(
    id: string,
    memberIds: string[],
    state: Partial<GroupingState> & { instructorIds?: string[]; period?: ProjectPeriod } = {},
  ): StoredProject {
    const project = { id, memberIds, status: 'ACTIVE' as const, groupingLocked: false, ...state };
    this.projects.push(project);
    return project;
  }
}
