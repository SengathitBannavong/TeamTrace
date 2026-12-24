import {
  GitHubTemporaryException,
  RateLimitException,
  RepoAccessLostException,
  type GitChanges,
  type InstalledRepository,
  type IGitSource,
  type RepoRef,
  type SyncWindow,
} from './IGitSource.js';

const EMPTY_CHANGES: GitChanges = { commits: [], pullRequests: [], reviews: [] };

export class FakeGitSource implements IGitSource {
  installed: InstalledRepository[] = [];
  readonly fetchRequests: Array<{
    repo: RepoRef;
    window: SyncWindow;
    knownShas: Set<string>;
  }> = [];
  private failure?: 'rate-limit' | 'access-lost' | 'temporary';
  private failureForRepositoryId?: string;

  constructor(
    private readonly changes: GitChanges = EMPTY_CHANGES,
    failure?: 'rate-limit' | 'access-lost' | 'temporary',
    failureForRepositoryId?: string,
  ) {
    this.failure = failure;
    this.failureForRepositoryId = failureForRepositoryId;
  }

  setFailure(
    failure?: 'rate-limit' | 'access-lost' | 'temporary',
    failureForRepositoryId?: string,
  ): void {
    this.failure = failure;
    this.failureForRepositoryId = failureForRepositoryId;
  }

  async fetchChanges(
    repo: RepoRef,
    window: SyncWindow,
    knownShas: Set<string>,
  ): Promise<GitChanges> {
    this.fetchRequests.push({ repo, window, knownShas });
    this.throwIfFailed(repo);
    return this.changes;
  }

  async listInstalledRepositories(): Promise<InstalledRepository[]> {
    return this.installed;
  }

  async getInstallUrl(): Promise<string> {
    return 'https://github.com/apps/fake-app/installations/new';
  }

  /** `login fullName` pairs refused by canWrite. */
  readonly readOnly = new Set<string>();

  async canWrite(fullName: string, githubLogin: string): Promise<boolean> {
    return !this.readOnly.has(`${githubLogin} ${fullName}`);
  }

  async hasAccess(repo: RepoRef): Promise<boolean> {
    this.throwIfFailed(repo);
    return true;
  }

  private throwIfFailed(repo: RepoRef): void {
    if (this.failureForRepositoryId && this.failureForRepositoryId !== repo.gitRepositoryId) {
      return;
    }
    if (this.failure === 'rate-limit') throw new RateLimitException();
    if (this.failure === 'access-lost') throw new RepoAccessLostException();
    if (this.failure === 'temporary') throw new GitHubTemporaryException();
  }
}
