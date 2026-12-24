import { readFileSync } from 'node:fs';
import { App, Octokit } from 'octokit';
import type { Octokit as InstallationOctokit } from 'octokit';
import type { InstalledRepository, RepoRef } from './IGitSource.js';
import type {
  GitHubCommitDetails,
  GitHubCommitSummary,
  GitHubPullRequest,
  GitHubReview,
  IGitHubBoundary,
} from './GitHubSubsystemController.js';

export class GitHubBoundary implements IGitHubBoundary {
  private readonly app: App;
  private readonly clients = new Map<string, Promise<InstallationOctokit>>();

  constructor(appId: string, privateKeyPath: string) {
    this.app = new App({
      appId,
      privateKey: readFileSync(privateKeyPath, 'utf8'),
      Octokit: Octokit.defaults({
        throttle: {
          onRateLimit: () => false,
          onSecondaryRateLimit: () => false,
        },
      }),
    });
  }

  async listInstalledRepositories(): Promise<InstalledRepository[]> {
    const repositories: InstalledRepository[] = [];
    for await (const { repository } of this.app.eachRepository.iterator()) {
      repositories.push({ githubRepoId: Number(repository.id), fullName: repository.full_name });
    }
    return repositories;
  }

  async getAppUrl(): Promise<string> {
    const { data } = await this.app.octokit.request('GET /app');
    if (!data) throw new Error('GitHub did not return the App');
    return data.html_url;
  }

  async getPermission(fullName: string, githubLogin: string): Promise<string> {
    const { owner, name } = splitFullName(fullName);
    const client = await this.getClient({ fullName });
    const { data } = await client.rest.repos.getCollaboratorPermissionLevel({
      owner,
      repo: name,
      username: githubLogin,
    });
    return data.permission;
  }

  async getRepository(repo: RepoRef): Promise<{ defaultBranch: string }> {
    const { owner, name } = splitFullName(repo.fullName);
    const { data } = await (await this.getClient(repo)).rest.repos.get({ owner, repo: name });
    return { defaultBranch: data.default_branch };
  }

  async listCommits(
    repo: RepoRef,
    branch: string,
    since: Date,
    until: Date,
    page: number,
    perPage: number,
  ): Promise<GitHubCommitSummary[]> {
    const { owner, name } = splitFullName(repo.fullName);
    try {
      const { data } = await (
        await this.getClient(repo)
      ).rest.repos.listCommits({
        owner,
        repo: name,
        sha: branch,
        since: since.toISOString(),
        until: until.toISOString(),
        page,
        per_page: perPage,
      });
      return data;
    } catch (error) {
      if (getStatus(error) === 409) return [];
      throw error;
    }
  }

  async getCommit(repo: RepoRef, sha: string): Promise<GitHubCommitDetails> {
    const { owner, name } = splitFullName(repo.fullName);
    const { data } = await (
      await this.getClient(repo)
    ).rest.repos.getCommit({
      owner,
      repo: name,
      ref: sha,
    });
    return data;
  }

  async listPullRequests(
    repo: RepoRef,
    page: number,
    perPage: number,
  ): Promise<GitHubPullRequest[]> {
    const { owner, name } = splitFullName(repo.fullName);
    const { data } = await (
      await this.getClient(repo)
    ).rest.pulls.list({
      owner,
      repo: name,
      state: 'all',
      sort: 'updated',
      direction: 'desc',
      page,
      per_page: perPage,
    });
    return data;
  }

  async listReviews(
    repo: RepoRef,
    prNumber: number,
    page: number,
    perPage: number,
  ): Promise<GitHubReview[]> {
    const { owner, name } = splitFullName(repo.fullName);
    const { data } = await (
      await this.getClient(repo)
    ).rest.pulls.listReviews({
      owner,
      repo: name,
      pull_number: prNumber,
      page,
      per_page: perPage,
    });
    return data;
  }

  private getClient(repo: Pick<RepoRef, 'fullName'>): Promise<InstallationOctokit> {
    const existing = this.clients.get(repo.fullName);
    if (existing) return existing;

    const clientPromise = this.createClient(repo);
    this.clients.set(repo.fullName, clientPromise);
    void clientPromise.catch(() => this.clients.delete(repo.fullName));
    return clientPromise;
  }

  private async createClient(repo: Pick<RepoRef, 'fullName'>): Promise<InstallationOctokit> {
    const { owner, name } = splitFullName(repo.fullName);
    const { data } = await this.app.octokit.request('GET /repos/{owner}/{repo}/installation', {
      owner,
      repo: name,
    });
    return this.app.getInstallationOctokit(data.id);
  }
}

function splitFullName(fullName: string): { owner: string; name: string } {
  const [owner, name] = fullName.split('/');
  if (!owner || !name || fullName.split('/').length !== 2) {
    throw new Error(`Invalid GitHub repository name: ${fullName}`);
  }
  return { owner, name };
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
