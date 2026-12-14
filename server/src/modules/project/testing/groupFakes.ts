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
};

export class InMemoryGroupRepository implements IGroupRepository {
  readonly projects: StoredProject[] = [];
  readonly groups: { id: string; projectId: string; name: string }[] = [];
  readonly members: StoredMember[] = [];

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
    const base = { groupId, projectId: project.id, projectStatus: project.status };
    const member = this.members.find(
      (m) => m.groupId === groupId && m.userId === userId && m.active,
    );
    if (member) return { ...base, role: member.isLeader ? 'LEADER' : 'MEMBER' };
    return project.instructorIds?.includes(userId) ? { ...base, role: 'INSTRUCTOR' } : null;
  }

  async createWithLeader(projectId: string, name: string, leaderId: string): Promise<CreatedGroup> {
    const groupIds = this.groups.filter((g) => g.projectId === projectId).map((g) => g.id);
    if (
      this.members.some((m) => m.active && m.userId === leaderId && groupIds.includes(m.groupId))
    ) {
      throw new AlreadyInGroupError();
    }
    if (this.groups.some((g) => g.projectId === projectId && g.name === name)) {
      throw new GroupNameTakenError(name);
    }
    const group = { id: `group-${this.groups.length + 1}`, projectId, name };
    this.groups.push(group);
    this.members.push({ groupId: group.id, userId: leaderId, isLeader: true, active: true });
    return { ...group, leaderId };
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

  async findProjectPeriod(projectId: string): Promise<ProjectPeriod | null> {
    return this.projects.find((p) => p.id === projectId)?.period ?? null;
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
