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
  isActiveInProjectGroup: boolean;
  isGroupLeader: boolean;
}
