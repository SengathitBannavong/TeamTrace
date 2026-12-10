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
