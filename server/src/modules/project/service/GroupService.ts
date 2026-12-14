import { AppError } from '../../../common/http/errors.js';
import {
  AlreadyInGroupError,
  GroupNameTakenError,
  type ActiveMember,
  type CreatedGroup,
  type GroupAccess,
  type GroupSummary,
  type ProjectPeriod,
} from '../domain/Group.js';
import type { IGroupRepository } from '../repository/GroupRepository.js';

export type { ActiveMember, CreatedGroup, GroupAccess, ProjectPeriod };
export type { GroupSummary };
export type { GroupRole } from '../domain/Group.js';

export interface IGroupService {
  /** Other modules ask here who the user is to a Group; null means the caller may not know the Group exists. */
  getGroupAccess(groupId: string, userId: string): Promise<GroupAccess | null>;
  createGroup(studentId: string, projectId: string, name: string): Promise<CreatedGroup>;
  listActiveMembers(groupId: string): Promise<ActiveMember[]>;
  listGroupsForInstructor(projectId: string, instructorId: string): Promise<GroupSummary[] | null>;
  listMyGroups(userId: string): Promise<GroupSummary[]>;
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

  listGroupsForInstructor(projectId: string, instructorId: string): Promise<GroupSummary[] | null> {
    return this.groups.listGroupsForInstructor(projectId, instructorId);
  }

  listMyGroups(userId: string): Promise<GroupSummary[]> {
    return this.groups.listMyGroups(userId);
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
}
