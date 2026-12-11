import { AppError } from '../../../common/http/errors.js';
import {
  AlreadyInGroupError,
  GroupLeaderTransferConflictError,
  GroupNameTakenError,
  type ActiveMember,
  type CreatedGroup,
  type GroupLeaderTransferResult,
  type GroupAccess,
  type ProjectPeriod,
} from '../domain/Group.js';
import type { IGroupRepository } from '../repository/GroupRepository.js';

export type { ActiveMember, CreatedGroup, GroupAccess, ProjectPeriod };
export type { GroupRole } from '../domain/Group.js';

export interface IGroupService {
  /** Other modules ask here who the user is to a Group; null means the caller may not know the Group exists. */
  getGroupAccess(groupId: string, userId: string): Promise<GroupAccess | null>;
  createGroup(studentId: string, projectId: string, name: string): Promise<CreatedGroup>;
  transferLeader(groupId: string, actorId: string, newLeaderId: string): Promise<void>;
  listActiveMembers(groupId: string): Promise<ActiveMember[]>;
  getProjectPeriod(projectId: string): Promise<ProjectPeriod | null>;
}

const conflict = (message: string, reason: string) => new AppError('CONFLICT', message, { reason });

export class GroupService implements IGroupService {
  constructor(private readonly groups: IGroupRepository) {}

  getGroupAccess(groupId: string, userId: string): Promise<GroupAccess | null> {
    return this.groups.findGroupAccess(groupId, userId);
  }

  listActiveMembers(groupId: string): Promise<ActiveMember[]> {
    return this.groups.listActiveMembers(groupId);
  }

  getProjectPeriod(projectId: string): Promise<ProjectPeriod | null> {
    return this.groups.findProjectPeriod(projectId);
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
      return await this.groups.createWithLeader(projectId, name, studentId);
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

  async transferLeader(groupId: string, actorId: string, newLeaderId: string): Promise<void> {
    const access = await this.getGroupAccess(groupId, actorId);
    if (!access || access.role !== 'LEADER') {
      throw new AppError('FORBIDDEN', 'Only the current Group Leader can transfer leadership');
    }
    if (newLeaderId === actorId) {
      throw conflict(
        'The current Group Leader cannot transfer leadership to themselves',
        'SAME_LEADER',
      );
    }

    try {
      const result: GroupLeaderTransferResult = await this.groups.transferLeader(
        groupId,
        actorId,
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
}
