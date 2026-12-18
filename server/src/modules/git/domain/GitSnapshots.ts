// NFR-13: Git activity is exposed per day (YYYY-MM-DD, Asia/Ho_Chi_Minh), never with a time.
export type CommitSnapshot = {
  groupId: string;
  authorUserId: string | null;
  day: string;
  linesChanged: number;
  isMerge: boolean;
};

export type PullRequestSnapshot = {
  groupId: string;
  number: number;
  authorUserId: string | null;
  day: string;
};

export type ReviewSnapshot = {
  groupId: string;
  prNumber: number;
  reviewerUserId: string | null;
  prAuthorUserId: string | null;
  day: string;
};

// The source data behind I3–I5 for one Student; links open the item on GitHub.
export type MemberCommit = { sha: string; day: string; linesChanged: number; url: string };
export type MemberReview = { prNumber: number; day: string; url: string };
export type MemberGitActivity = { commits: MemberCommit[]; reviews: MemberReview[] };
