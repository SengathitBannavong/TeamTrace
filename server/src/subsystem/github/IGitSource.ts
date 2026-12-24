export type RepoRef = { gitRepositoryId: string; fullName: string };
export type SyncWindow = { since: Date; until: Date };
export type CommitData = {
  sha: string;
  authorEmail: string;
  authorLogin: string | null;
  authoredAt: Date;
  linesChanged: number;
  isMerge: boolean;
};
export type PullRequestData = { number: number; authorLogin: string; openedAt: Date };
export type ReviewData = {
  githubReviewId: number;
  prNumber: number;
  reviewerLogin: string;
  submittedAt: Date;
};
export type InstalledRepository = { githubRepoId: number; fullName: string };
export type GitChanges = {
  commits: CommitData[];
  pullRequests: PullRequestData[];
  reviews: ReviewData[];
};

export interface IGitSource {
  fetchChanges(repo: RepoRef, window: SyncWindow, knownShas: Set<string>): Promise<GitChanges>;
  hasAccess(repo: RepoRef): Promise<boolean>;
  // FR10: only repositories where the system's GitHub App is installed can be linked.
  listInstalledRepositories(): Promise<InstalledRepository[]>;
  /** The GitHub page where a repository owner installs the App on their repositories. */
  getInstallUrl(): Promise<string>;
  /** Whether this GitHub user may push to the repository; false when the user does not exist. */
  canWrite(fullName: string, githubLogin: string): Promise<boolean>;
}

export class RateLimitException extends Error {
  constructor(message = 'GitHub rate limit exceeded') {
    super(message);
    this.name = 'RateLimitException';
  }
}

export class RepoAccessLostException extends Error {
  constructor(message = 'GitHub repository access was lost') {
    super(message);
    this.name = 'RepoAccessLostException';
  }
}

export class GitHubTemporaryException extends Error {
  constructor(message = 'GitHub is temporarily unavailable') {
    super(message);
    this.name = 'GitHubTemporaryException';
  }
}
