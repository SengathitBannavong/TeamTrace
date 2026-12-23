import type { EventBus } from '../../../common/event/EventBus.js';
import { TasksHandedOverEvent } from '../../../common/event/TasksHandedOverEvent.js';
import { AppError } from '../../../common/http/errors.js';
import {
  AlreadyInGroupError,
  GroupLeaderTransferConflictError,
  GroupNameTakenError,
  LeaderTransferRequiredError,
  type ActiveMember,
  type CreatedGroup,
  type Departure,
  type GroupEdit,
  type GroupLeaderTransferResult,
  type GroupAccess,
  type GroupRole,
  type GroupSummary,
  type MemberProfile,
  type ProjectGroup,
  type UngroupedStudent,
  type ProjectPeriod,
  type ProjectRoster,
  type ReportRoster,
} from '../domain/Group.js';
import type { IGroupRepository } from '../repository/GroupRepository.js';

export type { ProjectGroup };
export type { ActiveMember, CreatedGroup, GroupAccess, ProjectPeriod, ProjectRoster };
export type { GroupSummary, MemberProfile, ReportRoster };
export type { GroupRole } from '../domain/Group.js';

export interface IGroupService {
  /** Other modules ask here who the user is to a Group; null means the caller may not know the Group exists. */
  getGroupAccess(groupId: string, userId: string): Promise<GroupAccess | null>;
  createGroup(studentId: string, projectId: string, name: string): Promise<CreatedGroup>;
  /** UC23: the Instructor appoints the Leader (BR-02); also allowed after the lock (BR-04). */
  createGroupFor(
    instructorId: string,
    projectId: string,
    name: string,
    leaderId: string,
  ): Promise<CreatedGroup>;
  transferLeader(groupId: string, actorId: string, newLeaderId: string): Promise<void>;
  listActiveMembers(groupId: string): Promise<ActiveMember[]>;
  listGroupsForInstructor(projectId: string, instructorId: string): Promise<GroupSummary[] | null>;
  listMyGroups(userId: string): Promise<GroupSummary[]>;
  /** UC06: null means the caller may not know the Project exists. */
  listProjectGroups(projectId: string, userId: string): Promise<ProjectGroup[] | null>;
  /** UC23: Project members in no Group; null unless the caller is an Instructor of the Project. */
  listUngroupedStudents(projectId: string, userId: string): Promise<UngroupedStudent[] | null>;
  getProjectPeriod(projectId: string): Promise<ProjectPeriod | null>;
  getRoster(projectId: string): Promise<ProjectRoster | null>;
  getReportRoster(projectId: string): Promise<ReportRoster | null>;
  getMemberProfile(memberId: string): Promise<MemberProfile | null>;
  /** BR-22: the Instructor's confirmation marks the Student; reopening clears it. */
  setFreeRider(memberId: string, value: boolean): Promise<void>;
  setGroupingLock(
    projectId: string,
    actorId: string,
    locked: boolean,
  ): Promise<{ groupingLocked: boolean }>;
  assignStudent(
    projectId: string,
    actorId: string,
    userId: string,
    targetGroupId: string,
  ): Promise<{ projectId: string; userId: string; targetGroupId: string }>;
  leaveGroup(groupId: string, actorId: string): Promise<{ groupId: string; userId: string }>;
  /** UC23: takes a Student out of their Group; they stay in the Project. */
  removeStudent(projectId: string, actorId: string, userId: string): Promise<void>;
  /** UC06: the Group Leader or an Instructor of the Project; also after the lock. */
  updateGroup(groupId: string, actorId: string, edit: GroupEdit): Promise<void>;
  /** UC06: only when the Group Leader is the last member. */
  deleteGroup(groupId: string, actorId: string): Promise<void>;
}

const conflict = (message: string, reason: string) => new AppError('CONFLICT', message, { reason });

export class GroupService implements IGroupService {
  constructor(
    private readonly groups: IGroupRepository,
    private readonly events?: Pick<EventBus, 'publishAsync'>,
  ) {}

  getGroupAccess(groupId: string, userId: string): Promise<GroupAccess | null> {
    return this.groups.findGroupAccess(groupId, userId);
  }

  listActiveMembers(groupId: string): Promise<ActiveMember[]> {
    return this.groups.listActiveMembers(groupId);
  }

  listGroupsForInstructor(projectId: string, instructorId: string): Promise<GroupSummary[] | null> {
    return this.groups.listGroupsForInstructor(projectId, instructorId);
  }

  listMyGroups(userId: string): Promise<GroupSummary[]> {
    return this.groups.listMyGroups(userId);
  }

  listProjectGroups(projectId: string, userId: string): Promise<ProjectGroup[] | null> {
    return this.groups.listProjectGroups(projectId, userId);
  }

  listUngroupedStudents(projectId: string, userId: string): Promise<UngroupedStudent[] | null> {
    return this.groups.listUngroupedStudents(projectId, userId);
  }

  getProjectPeriod(projectId: string): Promise<ProjectPeriod | null> {
    return this.groups.findProjectPeriod(projectId);
  }

  getRoster(projectId: string): Promise<ProjectRoster | null> {
    return this.groups.findRoster(projectId);
  }

  getReportRoster(projectId: string): Promise<ReportRoster | null> {
    return this.groups.findReportRoster(projectId);
  }

  getMemberProfile(memberId: string): Promise<MemberProfile | null> {
    return this.groups.findMemberProfile(memberId);
  }

  setFreeRider(memberId: string, value: boolean): Promise<void> {
    return this.groups.setFreeRider(memberId, value);
  }

  async createGroup(studentId: string, projectId: string, name: string): Promise<CreatedGroup> {
    const state = await this.groups.findGroupingStateForMember(projectId, studentId);
    if (!state) throw new AppError('NOT_FOUND', 'Project not found');
    // BR-27: a closed Project is read-only.
    if (state.status === 'CLOSED') throw conflict('The Project is closed', 'PROJECT_CLOSED');
    // BR-04: after the lock only the Instructor changes Groups.
    if (state.groupingLocked) throw conflict('Grouping is locked', 'GROUPING_LOCKED');

    try {
      // FR08: the creator becomes the Group Leader.
      return (await this.groups.createWithLeader(projectId, name, studentId)).group;
    } catch (err) {
      // BR-01: a Student is in at most one Group per Project.
      if (err instanceof AlreadyInGroupError) {
        throw conflict('You are already in a Group of this Project', 'ALREADY_IN_GROUP');
      }
      if (err instanceof GroupNameTakenError) {
        throw conflict('A Group with this name already exists', 'GROUP_NAME_TAKEN');
      }
      throw err;
    }
  }

  async createGroupFor(
    instructorId: string,
    projectId: string,
    name: string,
    leaderId: string,
  ): Promise<CreatedGroup> {
    if (!(await this.groups.listGroupsForInstructor(projectId, instructorId))) {
      throw new AppError('NOT_FOUND', 'Project not found');
    }
    const state = await this.groups.findGroupingStateForMember(projectId, leaderId);
    if (!state) throw new AppError('NOT_FOUND', 'The Student has not joined this Project');
    if (state.status === 'CLOSED') throw conflict('The Project is closed', 'PROJECT_CLOSED');
    try {
      const { group, departure } = await this.groups.createWithLeader(
        projectId,
        name,
        leaderId,
        instructorId,
      );
      await this.announce(departure);
      return group;
    } catch (err) {
      if (err instanceof LeaderTransferRequiredError) {
        throw conflict(
          'Appoint another Group Leader before moving this Student',
          'LEADER_TRANSFER_REQUIRED',
        );
      }
      if (err instanceof GroupNameTakenError) {
        throw conflict('A Group with this name already exists', 'GROUP_NAME_TAKEN');
      }
      throw err;
    }
  }

  async transferLeader(groupId: string, actorId: string, newLeaderId: string): Promise<void> {
    const access = await this.getGroupAccess(groupId, actorId);
    if (!access || access.role === 'MEMBER') {
      throw new AppError('FORBIDDEN', 'Only the current Group Leader can transfer leadership');
    }
    if (access.projectStatus === 'CLOSED') {
      throw conflict('The Project is closed', 'PROJECT_CLOSED');
    }
    // BR-32: the Instructor appoints a new Leader before removing or moving the current one.
    const currentLeaderId =
      access.role === 'LEADER'
        ? actorId
        : ((await this.groups.listActiveMembers(groupId)).find((m) => m.isLeader)?.userId ?? '');
    if (newLeaderId === currentLeaderId) {
      throw conflict(
        'The current Group Leader cannot transfer leadership to themselves',
        'SAME_LEADER',
      );
    }

    try {
      const result: GroupLeaderTransferResult = await this.groups.transferLeader(
        groupId,
        currentLeaderId,
        newLeaderId,
      );
      if (result === 'NOT_MEMBER') {
        throw new AppError(
          'NOT_FOUND',
          'The new Group Leader must be an active member of this Group',
        );
      }
      if (result === 'LEADER_CHANGED') {
        throw new AppError('FORBIDDEN', 'Only the current Group Leader can transfer leadership');
      }
    } catch (err) {
      if (err instanceof GroupLeaderTransferConflictError) {
        throw conflict(
          'The Group changed during the leadership transfer',
          'LEADER_TRANSFER_CONFLICT',
        );
      }
      throw err;
    }
  }

  async setGroupingLock(
    projectId: string,
    actorId: string,
    locked: boolean,
  ): Promise<{ groupingLocked: boolean }> {
    const result = await this.groups.setGroupingLock(projectId, actorId, locked);
    if (result === 'NOT_FOUND') throw new AppError('NOT_FOUND', 'Project not found');
    if (result === 'FORBIDDEN') {
      throw new AppError('FORBIDDEN', 'Only an Instructor of this Project can change grouping');
    }
    if (result === 'PROJECT_CLOSED') {
      throw conflict('The Project is closed', 'PROJECT_CLOSED');
    }
    return { groupingLocked: locked };
  }

  async assignStudent(
    projectId: string,
    actorId: string,
    userId: string,
    targetGroupId: string,
  ): Promise<{ projectId: string; userId: string; targetGroupId: string }> {
    const result = await this.groups.assignStudent(projectId, actorId, userId, targetGroupId);
    if (result === 'NOT_FOUND')
      throw new AppError('NOT_FOUND', 'Student or target Group not found');
    if (result === 'FORBIDDEN') {
      throw new AppError('FORBIDDEN', 'Only an Instructor of this Project can assign Students');
    }
    if (result === 'PROJECT_CLOSED') {
      throw conflict('The Project is closed', 'PROJECT_CLOSED');
    }
    if (result === 'CROSS_PROJECT') {
      throw conflict('The target Group belongs to another Project', 'CROSS_PROJECT');
    }
    if (result === 'SAME_GROUP') {
      throw conflict('The Student is already in this Group', 'SAME_GROUP');
    }
    if (result === 'ALREADY_IN_GROUP') {
      throw conflict('The Student is already in a Group of this Project', 'ALREADY_IN_GROUP');
    }
    if (result === 'LEADER_TRANSFER_REQUIRED') {
      throw conflict(
        'Transfer the outgoing Group Leader position before moving this Student',
        'LEADER_TRANSFER_REQUIRED',
      );
    }
    await this.announce(result.departure);
    return { projectId, userId, targetGroupId };
  }

  async leaveGroup(groupId: string, actorId: string): Promise<{ groupId: string; userId: string }> {
    const result = await this.groups.leaveGroup(groupId, actorId);
    if (result === 'NOT_MEMBER')
      throw new AppError('NOT_FOUND', 'Active Group membership not found');
    if (result === 'PROJECT_CLOSED') {
      throw conflict('The Project is closed', 'PROJECT_CLOSED');
    }
    if (result === 'GROUPING_LOCKED') {
      throw conflict('Grouping is locked', 'GROUPING_LOCKED');
    }
    if (result === 'FORBIDDEN') {
      throw conflict(
        'The Group Leader must transfer leadership before leaving',
        'LEADER_TRANSFER_REQUIRED',
      );
    }
    await this.announce(result.departure);
    return { groupId, userId: actorId };
  }

  async removeStudent(projectId: string, actorId: string, userId: string): Promise<void> {
    const result = await this.groups.removeStudent(projectId, actorId, userId);
    if (result === 'NOT_FOUND')
      throw new AppError('NOT_FOUND', 'Active Group membership not found');
    if (result === 'FORBIDDEN') {
      throw new AppError('FORBIDDEN', 'Only an Instructor of this Project can remove Students');
    }
    if (result === 'PROJECT_CLOSED') throw conflict('The Project is closed', 'PROJECT_CLOSED');
    if (result === 'LEADER_TRANSFER_REQUIRED') {
      throw conflict(
        'Appoint another Group Leader before removing this Student',
        'LEADER_TRANSFER_REQUIRED',
      );
    }
    await this.announce(result.departure);
  }

  async updateGroup(groupId: string, actorId: string, edit: GroupEdit): Promise<void> {
    await this.requireRole(groupId, actorId, ['LEADER', 'INSTRUCTOR']);
    try {
      await this.groups.update(groupId, edit);
    } catch (err) {
      if (err instanceof GroupNameTakenError) {
        throw conflict('A Group with this name already exists', 'GROUP_NAME_TAKEN');
      }
      throw err;
    }
  }

  async deleteGroup(groupId: string, actorId: string): Promise<void> {
    const access = await this.requireRole(groupId, actorId, ['LEADER']);
    // BR-04: deleting the Group is also the Leader leaving it.
    if (access.groupingLocked) throw conflict('Grouping is locked', 'GROUPING_LOCKED');
    if ((await this.groups.deleteIfAlone(groupId, actorId)) === 'NOT_EMPTY') {
      throw conflict('The Group still has other members', 'GROUP_NOT_EMPTY');
    }
  }

  private async requireRole(
    groupId: string,
    actorId: string,
    roles: GroupRole[],
  ): Promise<GroupAccess> {
    const access = await this.getGroupAccess(groupId, actorId);
    if (!access) throw new AppError('NOT_FOUND', 'Group not found');
    if (!roles.includes(access.role)) {
      throw new AppError('FORBIDDEN', 'You cannot change this Group');
    }
    if (access.projectStatus === 'CLOSED') {
      throw conflict('The Project is closed', 'PROJECT_CLOSED');
    }
    return access;
  }

  private async announce(departure: Departure | null): Promise<void> {
    if (!departure?.leaderUserId || departure.movedTasks === 0) return;
    await this.events?.publishAsync(
      new TasksHandedOverEvent(
        departure.groupId,
        departure.leaderUserId,
        departure.studentName,
        departure.movedTasks,
      ),
    );
  }
}
