export type PeerReviewSubmissionStatus = 'DRAFT' | 'SUBMITTED';

export type PeerReviewRound = {
  id: string;
  projectId: string;
  openedAt: Date;
  closesAt: Date;
  closedAt: Date | null;
};

export type PeerRating = {
  rateeMemberId: string;
  score: number;
  comment: string;
};

export type PeerReviewSubmission = {
  id: string;
  roundId: string;
  reviewerMemberId: string;
  status: PeerReviewSubmissionStatus;
  submittedAt: Date | null;
  ratings: PeerRating[];
};

export type PeerReviewMember = {
  memberId: string;
  userId: string;
  name: string;
};

/** BR-14: what a rated Student may see, for one closed round. */
export type MyPeerReviewResult = { roundId: string; closedAt: Date; average: number };

export type PeerReviewRatee = PeerReviewMember;

export type MyPeerReviewSubmission = {
  round: PeerReviewRound;
  submission: PeerReviewSubmission | null;
  ratees: PeerReviewRatee[];
};

export type PeerReviewProgress = {
  roundId: string;
  totalMembers: number;
  submittedMembers: number;
  groups: {
    groupId: string;
    name: string;
    totalMembers: number;
    missingMembers: { memberId: string; name: string; studentCode?: string | null }[];
  }[];
};

// Counts active members only: a submission of a Student who left the Group no longer counts.
export function buildProgress(
  roundId: string,
  members: {
    memberId: string;
    name: string;
    studentCode?: string | null;
    groupId: string;
    groupName: string;
  }[],
  submittedMemberIds: ReadonlySet<string>,
): PeerReviewProgress {
  const groups = new Map<string, PeerReviewProgress['groups'][number]>();
  for (const { memberId, name, studentCode, groupId, groupName } of members) {
    const group = groups.get(groupId) ?? {
      groupId,
      name: groupName,
      totalMembers: 0,
      missingMembers: [],
    };
    group.totalMembers += 1;
    if (!submittedMemberIds.has(memberId)) {
      group.missingMembers.push({ memberId, name, studentCode });
    }
    groups.set(groupId, group);
  }
  return {
    roundId,
    totalMembers: members.length,
    submittedMembers: members.filter((m) => submittedMemberIds.has(m.memberId)).length,
    groups: [...groups.values()].sort((a, b) =>
      a.name.localeCompare(b.name, 'vi', { numeric: true }),
    ),
  };
}
