import type { PrismaClient } from '../../../common/persistence/prisma.js';
import type { LinkStatus, RepositoryLink } from '../domain/RepositoryLink.js';

export interface IRepositoryLinkRepository {
  findByGroup(groupId: string): Promise<RepositoryLink | null>;
  isLinkedInOtherGroup(projectId: string, groupId: string, githubRepoId: number): Promise<boolean>;
  replace(groupId: string, githubRepoId: number, fullName: string): Promise<RepositoryLink>;
  remove(groupId: string): Promise<void>;
  lastRun(gitRepositoryId: string): Promise<{ status: string; error: string | null } | null>;
  lastSyncedAt(gitRepositoryId: string): Promise<Date | null>;
}

type Row = {
  id: string;
  group_id: string;
  github_repo_id: bigint;
  full_name: string;
  link_status: string;
};

const toLink = (row: Row): RepositoryLink => ({
  id: row.id,
  groupId: row.group_id,
  githubRepoId: Number(row.github_repo_id),
  fullName: row.full_name,
  linkStatus: row.link_status as LinkStatus,
});

export class PrismaRepositoryLinkRepository implements IRepositoryLinkRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async findByGroup(groupId: string): Promise<RepositoryLink | null> {
    const row = await this.prisma.git_repository.findFirst({
      where: { group_id: groupId, link_status: { not: 'UNLINKED' } },
    });
    return row && toLink(row);
  }

  async isLinkedInOtherGroup(
    projectId: string,
    groupId: string,
    githubRepoId: number,
  ): Promise<boolean> {
    const row = await this.prisma.git_repository.findFirst({
      where: {
        github_repo_id: BigInt(githubRepoId),
        group_id: { not: groupId },
        link_status: { not: 'UNLINKED' },
        student_group: { project_id: projectId },
      },
      select: { id: true },
    });
    return row !== null;
  }

  async replace(groupId: string, githubRepoId: number, fullName: string): Promise<RepositoryLink> {
    return this.prisma.$transaction(async (tx) => {
      // spec/05-design.md: unlink keeps synced data, so the old link is only marked UNLINKED.
      await tx.git_repository.updateMany({
        where: { group_id: groupId, link_status: { not: 'UNLINKED' } },
        data: { link_status: 'UNLINKED' },
      });
      // Re-linking a repository this Group had before reuses its row, so its commits are not stored twice.
      const previous = await tx.git_repository.findFirst({
        where: { group_id: groupId, github_repo_id: BigInt(githubRepoId) },
        orderBy: { created_at: 'desc' },
      });
      const row = previous
        ? await tx.git_repository.update({
            where: { id: previous.id },
            data: { link_status: 'ACTIVE', full_name: fullName },
          })
        : await tx.git_repository.create({
            data: { group_id: groupId, github_repo_id: BigInt(githubRepoId), full_name: fullName },
          });
      return toLink(row);
    });
  }

  async remove(groupId: string): Promise<void> {
    await this.prisma.git_repository.updateMany({
      where: { group_id: groupId, link_status: { not: 'UNLINKED' } },
      data: { link_status: 'UNLINKED' },
    });
  }

  async lastRun(gitRepositoryId: string) {
    const run = await this.prisma.sync_run.findFirst({
      where: { git_repository_id: gitRepositoryId },
      orderBy: { started_at: 'desc' },
      select: { status: true, error: true },
    });
    return run;
  }

  async lastSyncedAt(gitRepositoryId: string): Promise<Date | null> {
    const rows = await this.prisma.$queryRaw<Array<{ last_synced_at: Date | null }>>`
      SELECT last_synced_at
      FROM v_repository_last_sync
      WHERE git_repository_id = ${gitRepositoryId}::uuid
    `;
    return rows[0]?.last_synced_at ?? null;
  }
}
