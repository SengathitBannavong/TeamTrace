import { describe, expect, it } from 'vitest';
import {
  GitHubSubsystemController,
  type GitHubCommitSummary,
  type GitHubPullRequest,
  type GitHubReview,
  type IGitHubBoundary,
} from './GitHubSubsystemController.js';
import {
  GitHubTemporaryException,
  RateLimitException,
  RepoAccessLostException,
} from './IGitSource.js';

const repo = { gitRepositoryId: 'repo-id', fullName: 'owner/repo' };
const window = { since: new Date('2026-01-01T00:00:00Z'), until: new Date('2026-12-31T23:59:59Z') };

class FakeGitHubBoundary implements IGitHubBoundary {
  commitPages: GitHubCommitSummary[][] = [];
  pullPages: GitHubPullRequest[][] = [];
  reviewPages = new Map<number, GitHubReview[][]>();
  commitRequests: string[] = [];
  commitListArgs: Array<{ branch: string; since: Date; until: Date; page: number }> = [];
  pullPagesRequested: number[] = [];
  commitFailure?: Error;
  repositoryFailure?: Error;

  installed = [{ githubRepoId: 7, fullName: 'owner/repo' }];

  async listInstalledRepositories() {
    return this.installed;
  }

  async getAppUrl() {
    return 'https://github.com/apps/teamtrace';
  }

  permission: string | Error = 'write';

  async getPermission() {
    if (this.permission instanceof Error) throw this.permission;
    return this.permission;
  }

  async getRepository() {
    if (this.repositoryFailure) throw this.repositoryFailure;
    return { defaultBranch: 'trunk' };
  }

  async listCommits(
    _repo: typeof repo,
    branch: string,
    since: Date,
    until: Date,
    page: number,
  ): Promise<GitHubCommitSummary[]> {
    this.commitListArgs.push({ branch, since, until, page });
    if (this.commitFailure) throw this.commitFailure;
    return this.commitPages[page - 1] ?? [];
  }

  async getCommit(_repo: typeof repo, sha: string) {
    this.commitRequests.push(sha);
    return {
      files: [{ filename: 'src/index.ts', additions: 3, deletions: 1 }],
      parents: [{ sha: 'p' }],
    };
  }

  async listPullRequests(_repo: typeof repo, page: number): Promise<GitHubPullRequest[]> {
    this.pullPagesRequested.push(page);
    return this.pullPages[page - 1] ?? [];
  }

  async listReviews(_repo: typeof repo, prNumber: number, page: number): Promise<GitHubReview[]> {
    return this.reviewPages.get(prNumber)?.[page - 1] ?? [];
  }
}

function summary(sha: string, authoredAt = '2026-06-01T00:00:00Z'): GitHubCommitSummary {
  return {
    sha,
    commit: { author: { email: `${sha}@example.com`, date: authoredAt } },
    author: { login: 'student' },
    parents: [{ sha: 'parent' }],
  };
}

describe('GitHubSubsystemController', () => {
  it('lists the repositories the GitHub App is installed on', async () => {
    const controller = new GitHubSubsystemController(new FakeGitHubBoundary());

    expect(await controller.getInstallUrl()).toBe(
      'https://github.com/apps/teamtrace/installations/new',
    );
    expect(await controller.listInstalledRepositories()).toEqual([
      { githubRepoId: 7, fullName: 'owner/repo' },
    ]);
  });

  it.each([
    ['admin', true],
    ['write', true],
    ['read', false],
    ['none', false],
    [Object.assign(new Error('Not Found'), { status: 404 }), false],
  ])('answers whether a user may write: %s → %s', async (permission, expected) => {
    const boundary = new FakeGitHubBoundary();
    boundary.permission = permission;

    expect(await new GitHubSubsystemController(boundary).canWrite('owner/repo', 'lan')).toBe(
      expected,
    );
  });

  it('uses the default branch, pages commits, and skips known SHAs', async () => {
    const boundary = new FakeGitHubBoundary();
    boundary.commitPages = [
      Array.from({ length: 100 }, (_, index) => summary(`sha-${index}`)),
      [summary('sha-100')],
    ];
    const controller = new GitHubSubsystemController(boundary);

    const changes = await controller.fetchChanges(repo, window, new Set(['sha-0']));

    expect(boundary.commitListArgs).toEqual([
      { branch: 'trunk', since: window.since, until: window.until, page: 1 },
      { branch: 'trunk', since: window.since, until: window.until, page: 2 },
    ]);
    expect(boundary.commitRequests).not.toContain('sha-0');
    expect(boundary.commitRequests).toContain('sha-100');
    expect(changes.commits).toHaveLength(100);
    expect(changes.commits[0]).toEqual({
      sha: 'sha-1',
      authorEmail: 'sha-1@example.com',
      authorLogin: 'student',
      authoredAt: new Date('2026-06-01T00:00:00Z'),
      linesChanged: 4,
      isMerge: false,
    });
  });

  it('does not fetch commit details for merge commits', async () => {
    const boundary = new FakeGitHubBoundary();
    boundary.commitPages = [
      [{ ...summary('merge-sha'), parents: [{ sha: 'parent-1' }, { sha: 'parent-2' }] }],
    ];

    const changes = await new GitHubSubsystemController(boundary).fetchChanges(
      repo,
      window,
      new Set(),
    );

    expect(boundary.commitRequests).toEqual([]);
    expect(changes.commits[0]).toEqual({
      sha: 'merge-sha',
      authorEmail: 'merge-sha@example.com',
      authorLogin: 'student',
      authoredAt: new Date('2026-06-01T00:00:00Z'),
      isMerge: true,
      linesChanged: 0,
    });
  });

  it('filters commits outside the requested Project window', async () => {
    const boundary = new FakeGitHubBoundary();
    boundary.commitPages = [
      [
        summary('before-window', '2025-12-31T23:59:59Z'),
        summary('inside-window'),
        summary('after-window', '2027-01-01T00:00:00Z'),
      ],
    ];

    const changes = await new GitHubSubsystemController(boundary).fetchChanges(
      repo,
      window,
      new Set(),
    );

    expect(changes.commits.map((commit) => commit.sha)).toEqual(['inside-window']);
    expect(boundary.commitRequests).toEqual(['inside-window']);
  });

  it('stops PR paging at the first item older than since and fetches reviews only for retained PRs', async () => {
    const boundary = new FakeGitHubBoundary();
    boundary.pullPages = [
      Array.from({ length: 100 }, (_, index) => ({
        number: index + 1,
        user: { login: 'student' },
        created_at: '2026-05-01T00:00:00Z',
        updated_at: '2026-06-01T00:00:00Z',
      })),
      [
        {
          number: 101,
          user: { login: 'student' },
          created_at: '2025-12-01T00:00:00Z',
          updated_at: '2025-12-02T00:00:00Z',
        },
        {
          number: 102,
          user: { login: 'student' },
          created_at: '2026-06-02T00:00:00Z',
          updated_at: '2026-06-03T00:00:00Z',
        },
      ],
    ];
    boundary.reviewPages.set(1, [
      [{ id: 11, user: { login: 'reviewer' }, submitted_at: '2026-06-02T00:00:00Z' }],
    ]);

    const changes = await new GitHubSubsystemController(boundary).fetchChanges(
      repo,
      window,
      new Set(),
    );

    expect(boundary.pullPagesRequested).toEqual([1, 2]);
    expect(changes.pullRequests).toHaveLength(100);
    expect(changes.reviews).toEqual([
      {
        githubReviewId: 11,
        prNumber: 1,
        reviewerLogin: 'reviewer',
        submittedAt: new Date('2026-06-02T00:00:00Z'),
      },
    ]);
  });

  it('maps rate limit responses to RateLimitException', async () => {
    const boundary = new FakeGitHubBoundary();
    boundary.commitFailure = Object.assign(new Error('API rate limit exceeded'), { status: 403 });
    await expect(
      new GitHubSubsystemController(boundary).fetchChanges(repo, window, new Set()),
    ).rejects.toBeInstanceOf(RateLimitException);
  });

  it('maps 401 responses to GitHubTemporaryException', async () => {
    const boundary = new FakeGitHubBoundary();
    boundary.commitFailure = Object.assign(new Error('invalid app credentials'), { status: 401 });
    await expect(
      new GitHubSubsystemController(boundary).fetchChanges(repo, window, new Set()),
    ).rejects.toBeInstanceOf(GitHubTemporaryException);
  });

  it('maps 403 responses without rate-limit evidence to RepoAccessLostException', async () => {
    const boundary = new FakeGitHubBoundary();
    boundary.commitFailure = Object.assign(new Error('Resource not accessible'), { status: 403 });
    await expect(
      new GitHubSubsystemController(boundary).fetchChanges(repo, window, new Set()),
    ).rejects.toBeInstanceOf(RepoAccessLostException);
  });

  it('maps missing repository responses to RepoAccessLostException', async () => {
    const boundary = new FakeGitHubBoundary();
    boundary.commitFailure = Object.assign(new Error('missing'), { status: 404 });
    await expect(
      new GitHubSubsystemController(boundary).fetchChanges(repo, window, new Set()),
    ).rejects.toBeInstanceOf(RepoAccessLostException);
  });

  it('returns false from hasAccess when repository access is lost', async () => {
    const boundary = new FakeGitHubBoundary();
    boundary.repositoryFailure = Object.assign(new Error('missing'), { status: 404 });

    await expect(new GitHubSubsystemController(boundary).hasAccess(repo)).resolves.toBe(false);
  });
});
