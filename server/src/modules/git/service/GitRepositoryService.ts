import { AppError } from '../../../common/http/errors.js';
import type { InstalledRepository, IGitSource } from '../../../subsystem/github/IGitSource.js';
import type { GroupAccess, GroupRole, IGroupService } from '../../project/service/GroupService.js';
import type { RepositoryLink, RepositoryStatus } from '../domain/RepositoryLink.js';
import type { IGitAccountRepository } from '../repository/GitAccountRepository.js';
import type { IRepositoryLinkRepository } from '../repository/RepositoryLinkRepository.js';
import type { IGitDataQuery } from './GitDataQuery.js';
import type { IGitSyncService } from './GitSyncService.js';

export type RepositoryCandidates = { repositories: InstalledRepository[]; installUrl: string };

export interface IGitRepositoryService {
  getRepositoryStatus(groupId: string, userId: string): Promise<RepositoryStatus>;
  listCandidates(groupId: string, userId: string): Promise<RepositoryCandidates>;
  linkRepository(groupId: string, userId: string, githubRepoId: number): Promise<RepositoryLink>;
  unlinkRepository(groupId: string, userId: string): Promise<void>;
  syncNow(groupId: string, userId: string): Promise<{ syncRunId: string; status: 'RUNNING' }>;
}

const ANY: GroupRole[] = ['LEADER', 'MEMBER', 'INSTRUCTOR'];
const LEADER: GroupRole[] = ['LEADER'];
const LEADER_OR_INSTRUCTOR: GroupRole[] = ['LEADER', 'INSTRUCTOR'];

// spec/07-api.md → Errors: a Group the caller has no relation to is reported as missing.
const notFound = (message: string, reason?: string) =>
  new AppError('NOT_FOUND', message, reason ? { reason } : {});
const conflict = (message: string, reason: string) => new AppError('CONFLICT', message, { reason });

export class GitRepositoryService implements IGitRepositoryService {
  constructor(
    private readonly links: IRepositoryLinkRepository,
    private readonly groups: Pick<IGroupService, 'getGroupAccess'>,
    private readonly source: IGitSource,
    private readonly sync: Pick<IGitSyncService, 'startSync'>,
    private readonly data: Pick<IGitDataQuery, 'getUnattributedRatio'>,
    private readonly accounts: Pick<IGitAccountRepository, 'findByUser'>,
  ) {}

  async getRepositoryStatus(groupId: string, userId: string): Promise<RepositoryStatus> {
    await this.access(groupId, userId, ANY);
    const link = await this.requireLink(groupId);
    return {
      fullName: link.fullName,
      linkStatus: link.linkStatus,
      lastSyncedAt: await this.links.lastSyncedAt(link.id),
      lastRun: await this.links.lastRun(link.id),
      // BR-26: the report warns when this passes the Project's threshold.
      unattributedRatio: await this.data.getUnattributedRatio(groupId),
    };
  }

  async listCandidates(groupId: string, userId: string): Promise<RepositoryCandidates> {
    await this.access(groupId, userId, LEADER);
    const login = await this.requireGithubLogin(userId);
    const [installed, installUrl] = await Promise.all([
      this.source.listInstalledRepositories(),
      this.source.getInstallUrl(),
    ]);
    // ponytail: one GitHub call per installed repository; list the user's own ones with their
    // OAuth token if the App is ever installed on many.
    const writable = await Promise.all(
      installed.map((repo) => this.source.canWrite(repo.fullName, login)),
    );
    return { repositories: installed.filter((_, i) => writable[i]), installUrl };
  }

  async linkRepository(
    groupId: string,
    userId: string,
    githubRepoId: number,
  ): Promise<RepositoryLink> {
    const access = await this.access(groupId, userId, LEADER, true);
    const login = await this.requireGithubLogin(userId);
    // AC1: only repositories where the GitHub App is installed.
    const installed = (await this.source.listInstalledRepositories()).find(
      (repo) => repo.githubRepoId === githubRepoId,
    );
    if (!installed) {
      throw conflict('The GitHub App is not installed on this repository', 'APP_NOT_INSTALLED');
    }
    // A Leader links only a repository they work in, never one of another Group or class.
    if (!(await this.source.canWrite(installed.fullName, login))) {
      throw conflict(
        'Your GitHub account cannot write to this repository',
        'NO_REPOSITORY_PERMISSION',
      );
    }
    // AC3: one repository cannot feed two Groups of the same Project.
    if (await this.links.isLinkedInOtherGroup(access.projectId, groupId, githubRepoId)) {
      throw conflict(
        'This repository is already linked to another Group of the Project',
        'REPOSITORY_ALREADY_LINKED',
      );
    }
    const current = await this.links.findByGroup(groupId);
    if (current?.githubRepoId === githubRepoId) return current;

    // AC4: replacing is allowed; the old link is kept as UNLINKED so its synced data still counts.
    const link = await this.links.replace(groupId, githubRepoId, installed.fullName);
    // AC2: first sync, not awaited so the response does not wait for GitHub.
    await this.sync.startSync(link.id, 'MANUAL');
    return link;
  }

  async unlinkRepository(groupId: string, userId: string): Promise<void> {
    await this.access(groupId, userId, LEADER, true);
    await this.links.remove(groupId);
  }

  async syncNow(
    groupId: string,
    userId: string,
  ): Promise<{ syncRunId: string; status: 'RUNNING' }> {
    await this.access(groupId, userId, LEADER_OR_INSTRUCTOR, true);
    const link = await this.requireLink(groupId);
    const run = await this.sync.startSync(link.id, 'MANUAL');
    return { syncRunId: run.id, status: 'RUNNING' };
  }

  private async access(
    groupId: string,
    userId: string,
    allowed: GroupRole[],
    writes = false,
  ): Promise<GroupAccess> {
    const access = await this.groups.getGroupAccess(groupId, userId);
    if (!access) throw notFound('Group not found');
    if (!allowed.includes(access.role)) {
      throw new AppError('FORBIDDEN', 'You do not have access to this resource');
    }
    // BR-27: a closed Project is read-only.
    if (writes && access.projectStatus === 'CLOSED') {
      throw conflict('The Project is closed', 'PROJECT_CLOSED');
    }
    return access;
  }

  private async requireGithubLogin(userId: string): Promise<string> {
    const account = await this.accounts.findByUser(userId);
    if (!account) throw conflict('No GitHub account is linked', 'NO_GITHUB_ACCOUNT');
    return account.githubLogin;
  }

  private async requireLink(groupId: string): Promise<RepositoryLink> {
    const link = await this.links.findByGroup(groupId);
    if (!link) throw notFound('This Group has no linked repository', 'NO_REPOSITORY');
    return link;
  }
}
