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

/** What the Group Leader sees: who is asking, not only an id. */
export type JoinRequestListItem = JoinRequestRecord & { userName: string };

export interface GroupContextForJoin {
  groupId: string;
  groupName: string;
  leaderUserId: string | null;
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
