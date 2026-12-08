import {
  assertCanDecideRequest,
  assertCanRequestJoin,
  JoinRequestError,
  type JoinRequestRecord,
} from '../domain/JoinRequest.js';
import type { IJoinRequestRepository } from '../repository/JoinRequestRepository.js';

export interface IGroupJoinService {
  requestJoin(groupId: string, actorUserId: string): Promise<JoinRequestRecord>;
  cancelJoinRequest(requestId: string, actorUserId: string): Promise<JoinRequestRecord>;
  listJoinRequests(groupId: string, actorUserId: string): Promise<JoinRequestRecord[]>;
  approveJoinRequest(requestId: string, actorUserId: string): Promise<JoinRequestRecord>;
  rejectJoinRequest(requestId: string, actorUserId: string): Promise<JoinRequestRecord>;
}

export class GroupJoinService implements IGroupJoinService {
  constructor(private readonly repo: IJoinRequestRepository) {}

  async requestJoin(groupId: string, actorUserId: string): Promise<JoinRequestRecord> {
    const ctx = await this.repo.getGroupContext(groupId, actorUserId);
    if (!ctx) {
      throw new JoinRequestError(404, 'NOT_FOUND', 'Group not found');
    }
    const existingPending = await this.repo.findPendingByGroupAndUser(groupId, actorUserId);
    assertCanRequestJoin(ctx, Boolean(existingPending));
    return this.repo.createPending(groupId, actorUserId);
  }

  async cancelJoinRequest(requestId: string, actorUserId: string): Promise<JoinRequestRecord> {
    const reqItem = await this.repo.findById(requestId);
    if (!reqItem) {
      throw new JoinRequestError(404, 'NOT_FOUND', 'Join request not found');
    }
    if (reqItem.userId !== actorUserId) {
      throw new JoinRequestError(403, 'FORBIDDEN', 'Only the requester can cancel this request');
    }
    if (reqItem.status !== 'PENDING') {
      throw new JoinRequestError(
        409,
        'INVALID_TRANSITION',
        `Cannot cancel join request with status ${reqItem.status}`,
      );
    }
    return this.repo.cancelPending(requestId, actorUserId);
  }

  async listJoinRequests(groupId: string, actorUserId: string): Promise<JoinRequestRecord[]> {
    const ctx = await this.repo.getGroupContext(groupId, actorUserId);
    if (!ctx) {
      throw new JoinRequestError(404, 'NOT_FOUND', 'Group not found');
    }
    if (!ctx.isGroupLeader) {
      throw new JoinRequestError(403, 'FORBIDDEN', 'Only the group leader can view join requests');
    }
    return this.repo.listByGroup(groupId);
  }

  async approveJoinRequest(requestId: string, actorUserId: string): Promise<JoinRequestRecord> {
    const reqItem = await this.repo.findById(requestId);
    if (!reqItem) {
      throw new JoinRequestError(404, 'NOT_FOUND', 'Join request not found');
    }
    const ctx = await this.repo.getGroupContext(reqItem.groupId, actorUserId);
    if (!ctx) {
      throw new JoinRequestError(404, 'NOT_FOUND', 'Group not found');
    }
    assertCanDecideRequest(reqItem, ctx);
    assertCanRequestJoin(ctx, false);
    return this.repo.approveRequest(requestId, reqItem.groupId, reqItem.userId, actorUserId);
  }

  async rejectJoinRequest(requestId: string, actorUserId: string): Promise<JoinRequestRecord> {
    const reqItem = await this.repo.findById(requestId);
    if (!reqItem) {
      throw new JoinRequestError(404, 'NOT_FOUND', 'Join request not found');
    }
    const ctx = await this.repo.getGroupContext(reqItem.groupId, actorUserId);
    if (!ctx) {
      throw new JoinRequestError(404, 'NOT_FOUND', 'Group not found');
    }
    assertCanDecideRequest(reqItem, ctx);
    return this.repo.rejectRequest(requestId, actorUserId);
  }
}
