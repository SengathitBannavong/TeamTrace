export type JoinRequestStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'CANCELLED';

export interface JoinRequestRecord {
  id: string;
  groupId: string;
  userId: string;
  status: JoinRequestStatus;
  decidedBy: string | null;
  decidedAt: Date | null;
  createdAt: Date;
}

export interface GroupContextForJoin {
  groupId: string;
  projectId: string;
  projectStatus: 'ACTIVE' | 'CLOSED';
  groupingLocked: boolean;
  maxGroupSize: number;
  activeMemberCount: number;
  isActiveProjectMember: boolean;
  isActiveGroupMember: boolean;
  isGroupLeader: boolean;
}

export class JoinRequestError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    message: string,
    public readonly details: Record<string, unknown> = {},
  ) {
    super(message);
    this.name = 'JoinRequestError';
  }
}

export function assertCanRequestJoin(ctx: GroupContextForJoin, hasPendingRequest: boolean): void {
  if (ctx.projectStatus === 'CLOSED') {
    throw new JoinRequestError(409, 'CONFLICT', 'Project is closed', { reason: 'PROJECT_CLOSED' });
  }
  if (ctx.groupingLocked) {
    throw new JoinRequestError(409, 'CONFLICT', 'Grouping is locked', {
      reason: 'GROUPING_LOCKED',
    });
  }
  if (!ctx.isActiveProjectMember) {
    throw new JoinRequestError(403, 'FORBIDDEN', 'Not a member of this project');
  }
  if (ctx.isActiveGroupMember) {
    throw new JoinRequestError(409, 'CONFLICT', 'Already a member of this group', {
      reason: 'ALREADY_IN_GROUP',
    });
  }
  if (hasPendingRequest) {
    throw new JoinRequestError(409, 'CONFLICT', 'Pending join request already exists', {
      reason: 'DUPLICATE_PENDING_REQUEST',
    });
  }
  if (ctx.activeMemberCount >= ctx.maxGroupSize) {
    throw new JoinRequestError(409, 'CONFLICT', 'Group is full', { reason: 'GROUP_FULL' });
  }
}

export function assertCanDecideRequest(
  request: JoinRequestRecord | null,
  ctx: GroupContextForJoin,
): JoinRequestRecord {
  if (!request) {
    throw new JoinRequestError(404, 'NOT_FOUND', 'Join request not found');
  }
  if (!ctx.isGroupLeader) {
    throw new JoinRequestError(403, 'FORBIDDEN', 'Only the group leader can decide join requests');
  }
  if (request.status !== 'PENDING') {
    throw new JoinRequestError(
      409,
      'INVALID_TRANSITION',
      `Cannot decide join request with status ${request.status}`,
    );
  }
  return request;
}
