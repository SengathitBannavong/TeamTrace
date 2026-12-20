export type EmailClaimStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export type EmailClaim = {
  id: string;
  groupId: string;
  userId: string;
  userName: string;
  email: string;
  status: EmailClaimStatus;
  createdAt: Date;
  decidedAt: Date | null;
};

/** Unattributed Commits of one author email, with the same filters as the Indicators (BR-25). */
export type UnattributedEmail = {
  email: string;
  commits: number;
  linesChanged: number;
  firstDay: string;
  lastDay: string;
};

/** BR-12: an email belongs to one Student per Group. */
export class EmailAlreadyAssignedError extends Error {}
