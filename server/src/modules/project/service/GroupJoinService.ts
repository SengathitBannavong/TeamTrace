import type { EventBus } from '../../../common/event/EventBus.js';
import { JoinRequestCreatedEvent } from '../../../common/event/JoinRequestCreatedEvent.js';
import { JoinRequestDecidedEvent } from '../../../common/event/JoinRequestDecidedEvent.js';
import { AppError } from '../../../common/http/errors.js';
import { AlreadyInGroupError } from '../domain/Group.js';
import type {
  GroupContextForJoin,
  JoinRequestListItem,
  JoinRequestRecord,
} from '../domain/JoinRequest.js';
import type { IJoinRequestRepository } from '../repository/JoinRequestRepository.js';

const alreadyInGroup = () =>
  new AppError('CONFLICT', 'Already a member of a group in this project', {
    reason: 'ALREADY_IN_GROUP',
  });

export interface IGroupJoinService {
  requestJoin(groupId: string, actorUserId: string): Promise<JoinRequestRecord>;
  cancelJoinRequest(requestId: string, actorUserId: string): Promise<JoinRequestRecord>;
  listJoinRequests(groupId: string, actorUserId: string): Promise<JoinRequestListItem[]>;
  approveJoinRequest(requestId: string, actorUserId: string): Promise<JoinRequestRecord>;
  rejectJoinRequest(requestId: string, actorUserId: string): Promise<JoinRequestRecord>;
}

export class GroupJoinService implements IGroupJoinService {
  constructor(
    private readonly repo: IJoinRequestRepository,
    private readonly events: Pick<EventBus, 'publishAsync'>,
  ) {}

  async requestJoin(groupId: string, actorUserId: string): Promise<JoinRequestRecord> {
    const context = await this.getGroupContext(groupId, actorUserId);
    const pending = await this.repo.findPendingByGroupAndUser(groupId, actorUserId);
    this.assertCanRequestJoin(context, Boolean(pending));
    const created = await this.repo.createPending(groupId, actorUserId);
    if (context.leaderUserId) {
      await this.events.publishAsync(
        new JoinRequestCreatedEvent(
          context.projectId,
          context.groupName,
          created.userName,
          context.leaderUserId,
        ),
      );
    }
    return created;
  }

  async cancelJoinRequest(requestId: string, actorUserId: string): Promise<JoinRequestRecord> {
    const joinRequest = await this.getJoinRequest(requestId);
    if (joinRequest.userId !== actorUserId) {
      throw new AppError('FORBIDDEN', 'Only the requester can cancel this request');
    }
    if (joinRequest.status !== 'PENDING') {
      throw new AppError(
        'INVALID_TRANSITION',
        `Cannot cancel join request with status ${joinRequest.status}`,
      );
    }
    return this.repo.cancelPending(requestId, actorUserId);
  }

  async listJoinRequests(groupId: string, actorUserId: string): Promise<JoinRequestListItem[]> {
    const context = await this.getGroupContext(groupId, actorUserId);
    if (!context.isGroupLeader) {
      throw new AppError('FORBIDDEN', 'Only the group leader can view join requests');
    }
    return this.repo.listByGroup(groupId);
  }

  async approveJoinRequest(requestId: string, actorUserId: string): Promise<JoinRequestRecord> {
    const joinRequest = await this.getJoinRequest(requestId);
    const leaderContext = await this.getGroupContext(joinRequest.groupId, actorUserId);
    this.assertCanDecideRequest(joinRequest, leaderContext);
    const requesterContext = await this.getGroupContext(joinRequest.groupId, joinRequest.userId);
    this.assertCanRequestJoin(requesterContext, false);
    const approved = await this.repo
      .approveRequest(requestId, joinRequest.groupId, joinRequest.userId, actorUserId)
      .catch((err: unknown) => {
        throw err instanceof AlreadyInGroupError ? alreadyInGroup() : err;
      });
    await this.publishDecision(leaderContext, joinRequest.userId, 'APPROVED');
    return approved;
  }

  async rejectJoinRequest(requestId: string, actorUserId: string): Promise<JoinRequestRecord> {
    const joinRequest = await this.getJoinRequest(requestId);
    const context = await this.getGroupContext(joinRequest.groupId, actorUserId);
    this.assertCanDecideRequest(joinRequest, context);
    const rejected = await this.repo.rejectRequest(requestId, actorUserId);
    await this.publishDecision(context, joinRequest.userId, 'REJECTED');
    return rejected;
  }

  // US-11: the Student learns the answer without opening the Group page again.
  private publishDecision(
    group: GroupContextForJoin,
    studentUserId: string,
    decision: 'APPROVED' | 'REJECTED',
  ): Promise<void> {
    return this.events.publishAsync(
      new JoinRequestDecidedEvent(group.projectId, group.groupName, studentUserId, decision),
    );
  }

  private async getGroupContext(
    groupId: string,
    actorUserId: string,
  ): Promise<GroupContextForJoin> {
    const context = await this.repo.getGroupContext(groupId, actorUserId);
    if (!context) throw new AppError('NOT_FOUND', 'Group not found');
    return context;
  }

  private async getJoinRequest(requestId: string): Promise<JoinRequestRecord> {
    const joinRequest = await this.repo.findById(requestId);
    if (!joinRequest) throw new AppError('NOT_FOUND', 'Join request not found');
    return joinRequest;
  }

  private assertCanRequestJoin(context: GroupContextForJoin, hasPendingRequest: boolean): void {
    if (context.projectStatus !== 'ACTIVE') {
      throw new AppError('CONFLICT', 'Project is closed', { reason: 'PROJECT_CLOSED' });
    }
    if (context.groupingLocked) {
      throw new AppError('CONFLICT', 'Grouping is locked', { reason: 'GROUPING_LOCKED' });
    }
    if (!context.isActiveProjectMember) {
      throw new AppError('FORBIDDEN', 'Not a member of this project');
    }
    if (context.isActiveGroupMember || context.isActiveInProjectGroup) {
      throw alreadyInGroup();
    }
    if (hasPendingRequest) {
      throw new AppError('CONFLICT', 'Pending join request already exists', {
        reason: 'DUPLICATE_PENDING_REQUEST',
      });
    }
    if (context.activeMemberCount >= context.maxGroupSize) {
      throw new AppError('CONFLICT', 'Group is full', { reason: 'GROUP_FULL' });
    }
  }

  private assertCanDecideRequest(
    joinRequest: JoinRequestRecord,
    context: GroupContextForJoin,
  ): void {
    if (!context.isGroupLeader) {
      throw new AppError('FORBIDDEN', 'Only the group leader can decide join requests');
    }
    if (joinRequest.status !== 'PENDING') {
      throw new AppError(
        'INVALID_TRANSITION',
        `Cannot decide join request with status ${joinRequest.status}`,
      );
    }
  }
}
