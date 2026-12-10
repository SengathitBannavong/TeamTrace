import type { LinkedGithubAccount } from '../domain/LinkedGithubAccount.js';
import {
  githubAccountTaken,
  type IGitAccountRepository,
} from '../repository/GitAccountRepository.js';
import type { RepositoryLink } from '../domain/RepositoryLink.js';
import type { IRepositoryLinkRepository } from '../repository/RepositoryLinkRepository.js';

export class InMemoryRepositoryLinkRepository implements IRepositoryLinkRepository {
  readonly rows: RepositoryLink[] = [];
  /** group id → project id, so "same Project" can be answered without the project module. */
  readonly groupProject = new Map<string, string>();
  lastRunResult: { status: string; error: string | null } | null = null;
  syncedAt: Date | null = null;

  async findByGroup(groupId: string) {
    return this.rows.find((r) => r.groupId === groupId && r.linkStatus !== 'UNLINKED') ?? null;
  }

  async isLinkedInOtherGroup(projectId: string, groupId: string, githubRepoId: number) {
    return this.rows.some(
      (r) =>
        r.githubRepoId === githubRepoId &&
        r.groupId !== groupId &&
        r.linkStatus !== 'UNLINKED' &&
        this.groupProject.get(r.groupId) === projectId,
    );
  }

  async replace(groupId: string, githubRepoId: number, fullName: string) {
    await this.remove(groupId);
    const previous = this.rows.find(
      (r) => r.groupId === groupId && r.githubRepoId === githubRepoId,
    );
    if (previous) {
      Object.assign(previous, { linkStatus: 'ACTIVE', fullName });
      return { ...previous };
    }
    const link: RepositoryLink = {
      id: `repo-${this.rows.length + 1}-${githubRepoId}`,
      groupId,
      githubRepoId,
      fullName,
      linkStatus: 'ACTIVE',
    };
    this.rows.push(link);
    return { ...link };
  }

  async remove(groupId: string) {
    for (const r of this.rows) {
      if (r.groupId === groupId && r.linkStatus !== 'UNLINKED') r.linkStatus = 'UNLINKED';
    }
  }

  async lastRun() {
    return this.lastRunResult;
  }

  async lastSyncedAt() {
    return this.syncedAt;
  }
}

export class InMemoryGitAccountRepository implements IGitAccountRepository {
  readonly rows: LinkedGithubAccount[] = [];

  async findByUser(userId: string) {
    return this.rows.find((r) => r.userId === userId) ?? null;
  }

  async save(userId: string, githubUserId: number, githubLogin: string) {
    // Same guard as the DB UNIQUE constraints.
    if (
      this.rows.some(
        (r) =>
          r.userId !== userId && (r.githubUserId === githubUserId || r.githubLogin === githubLogin),
      )
    ) {
      throw githubAccountTaken();
    }
    await this.remove(userId);
    const account = { userId, githubUserId, githubLogin, linkedAt: new Date() };
    this.rows.push(account);
    return { ...account };
  }

  async remove(userId: string) {
    const i = this.rows.findIndex((r) => r.userId === userId);
    if (i >= 0) this.rows.splice(i, 1);
    return i >= 0;
  }
}
