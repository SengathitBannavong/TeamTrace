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
  missingMembers: { memberId: string; name: string }[];
};
