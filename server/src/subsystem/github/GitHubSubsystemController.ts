import {
  GitHubTemporaryException,
  RateLimitException,
  RepoAccessLostException,
  type GitChanges,
  type InstalledRepository,
  type RepoRef,
  type SyncWindow,
} from './IGitSource.js';
import { filterCommit, type CommitFile, type CommitParent } from './filterCommit.js';

const PER_PAGE = 100;

export type GitHubCommitSummary = {
  sha: string;
  commit: {
    author: { email?: string | null; date?: string | null } | null;
  };
  author: { login: string } | Record<string, never> | null;
  parents: CommitParent[];
};
export type GitHubCommitDetails = {
  files?: Array<{
    filename: string | null;
    additions: number | null;
    deletions: number | null;
  }>;
  parents: CommitParent[];
};
export type GitHubPullRequest = {
  number: number;
  user: { login: string } | null;
  created_at: string;
  updated_at: string;
};
export type GitHubReview = {
  id: number | bigint;
  user: { login: string } | null;
  submitted_at?: string | null;
};

export interface IGitHubBoundary {
  listInstalledRepositories(): Promise<InstalledRepository[]>;
  getAppUrl(): Promise<string>;
  /** GitHub's own words: admin, write, read or none. Everyone has `read` on a public repository. */
  getPermission(fullName: string, githubLogin: string): Promise<string>;
  getRepository(repo: RepoRef): Promise<{ defaultBranch: string }>;
  listCommits(
    repo: RepoRef,
    branch: string,
    since: Date,
    until: Date,
    page: number,
    perPage: number,
  ): Promise<GitHubCommitSummary[]>;
  getCommit(repo: RepoRef, sha: string): Promise<GitHubCommitDetails>;
  listPullRequests(repo: RepoRef, page: number, perPage: number): Promise<GitHubPullRequest[]>;
  listReviews(
    repo: RepoRef,
    prNumber: number,
    page: number,
    perPage: number,
  ): Promise<GitHubReview[]>;
}

export class GitHubSubsystemController {
  constructor(private readonly boundary: IGitHubBoundary) {}

  async fetchChanges(
    repo: RepoRef,
    window: SyncWindow,
    knownShas: Set<string>,
  ): Promise<GitChanges> {
    const repository = await this.call(() => this.boundary.getRepository(repo));
    const commits = await this.fetchCommits(repo, repository.defaultBranch, window, knownShas);
    const pullRequests = await this.fetchPullRequests(repo, window.since);
    const reviews = await this.fetchReviews(repo, pullRequests);
    return { commits, pullRequests, reviews };
  }

  listInstalledRepositories(): Promise<InstalledRepository[]> {
    return this.call(() => this.boundary.listInstalledRepositories());
  }

  async getInstallUrl(): Promise<string> {
    return `${await this.call(() => this.boundary.getAppUrl())}/installations/new`;
  }

  async canWrite(fullName: string, githubLogin: string): Promise<boolean> {
    try {
      const permission = await this.call(() => this.boundary.getPermission(fullName, githubLogin));
      return permission === 'admin' || permission === 'write';
    } catch (error) {
      // GitHub answers 404 for an unknown user, too.
      if (error instanceof RepoAccessLostException) return false;
      throw error;
    }
  }

  async hasAccess(repo: RepoRef): Promise<boolean> {
    try {
      await this.call(() => this.boundary.getRepository(repo));
      return true;
    } catch (error) {
      if (error instanceof RepoAccessLostException) return false;
      throw error;
    }
  }

  private async fetchCommits(
    repo: RepoRef,
    defaultBranch: string,
    window: SyncWindow,
    knownShas: Set<string>,
  ): Promise<GitChanges['commits']> {
    const commits: GitChanges['commits'] = [];
    for (let page = 1; ; page += 1) {
      const summaries = await this.call(() =>
        this.boundary.listCommits(repo, defaultBranch, window.since, window.until, page, PER_PAGE),
      );
      for (const summary of summaries) {
        const author = summary.commit.author;
        if (!author?.email || !author.date) continue;
        const authoredAt = new Date(author.date);
        if (authoredAt < window.since || authoredAt > window.until || knownShas.has(summary.sha)) {
          continue;
        }

        const isMerge = summary.parents.length >= 2;
        const details = isMerge
          ? { files: [], parents: summary.parents }
          : await this.call(() => this.boundary.getCommit(repo, summary.sha));
        const files: CommitFile[] = (details.files ?? []).flatMap((file) =>
          file.filename && file.additions !== null && file.deletions !== null
            ? [{ filename: file.filename, additions: file.additions, deletions: file.deletions }]
            : [],
        );
        const filtered = filterCommit(files, details.parents);
        commits.push({
          sha: summary.sha,
          authorEmail: author.email,
          authorLogin: summary.author?.login ?? null,
          authoredAt,
          ...filtered,
        });
      }
      if (summaries.length < PER_PAGE) break;
    }
    return commits;
  }

  private async fetchPullRequests(repo: RepoRef, since: Date): Promise<GitChanges['pullRequests']> {
    const pullRequests: GitChanges['pullRequests'] = [];
    for (let page = 1; ; page += 1) {
      const items = await this.call(() => this.boundary.listPullRequests(repo, page, PER_PAGE));
      let reachedSince = false;
      for (const pullRequest of items) {
        if (new Date(pullRequest.updated_at) < since) {
          reachedSince = true;
          break;
        }
        if (pullRequest.user) {
          pullRequests.push({
            number: pullRequest.number,
            authorLogin: pullRequest.user.login,
            openedAt: new Date(pullRequest.created_at),
          });
        }
      }
      if (reachedSince || items.length < PER_PAGE) break;
    }
    return pullRequests;
  }

  private async fetchReviews(
    repo: RepoRef,
    pullRequests: GitChanges['pullRequests'],
  ): Promise<GitChanges['reviews']> {
    const reviews: GitChanges['reviews'] = [];
    for (const pullRequest of pullRequests) {
      for (let page = 1; ; page += 1) {
        const items = await this.call(() =>
          this.boundary.listReviews(repo, pullRequest.number, page, PER_PAGE),
        );
        for (const review of items) {
          if (review.submitted_at && review.user) {
            reviews.push({
              githubReviewId: Number(review.id),
              prNumber: pullRequest.number,
              reviewerLogin: review.user.login,
              submittedAt: new Date(review.submitted_at),
            });
          }
        }
        if (items.length < PER_PAGE) break;
      }
    }
    return reviews;
  }

  private async call<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (error instanceof RateLimitException || error instanceof RepoAccessLostException) {
        throw error;
      }
      const status = getStatus(error);
      if (status === 401) {
        throw new GitHubTemporaryException(error instanceof Error ? error.message : undefined);
      }
      if (status === 403) {
        if (getRateLimitRemaining(error) === '0' || /rate limit/i.test(getMessage(error))) {
          throw new RateLimitException(error instanceof Error ? error.message : undefined);
        }
        throw new RepoAccessLostException(error instanceof Error ? error.message : undefined);
      }
      if (status === 429) {
        throw new RateLimitException(error instanceof Error ? error.message : undefined);
      }
      if (status === 404) {
        throw new RepoAccessLostException(error instanceof Error ? error.message : undefined);
      }
      if (status === undefined || status >= 500) {
        throw new GitHubTemporaryException(error instanceof Error ? error.message : undefined);
      }
      throw error;
    }
  }
}

function getRateLimitRemaining(error: unknown): string | undefined {
  if (typeof error !== 'object' || error === null || !('response' in error)) return undefined;
  const response = error.response;
  if (typeof response !== 'object' || response === null || !('headers' in response)) {
    return undefined;
  }
  const headers = response.headers;
  if (typeof headers !== 'object' || headers === null) return undefined;
  const remaining = Object.entries(headers).find(
    ([name]) => name.toLowerCase() === 'x-ratelimit-remaining',
  )?.[1];
  return typeof remaining === 'string' || typeof remaining === 'number'
    ? String(remaining)
    : undefined;
}

function getMessage(error: unknown): string {
  return error instanceof Error ? error.message : '';
}

function getStatus(error: unknown): number | undefined {
  if (typeof error !== 'object' || error === null) return undefined;
  if ('status' in error && typeof error.status === 'number') return error.status;
  if (
    'response' in error &&
    typeof error.response === 'object' &&
    error.response !== null &&
    'status' in error.response &&
    typeof error.response.status === 'number'
  ) {
    return error.response.status;
  }
  return undefined;
}
