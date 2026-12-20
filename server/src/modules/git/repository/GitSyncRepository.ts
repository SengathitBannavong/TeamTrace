import { AppError } from '../../../common/http/errors.js';
import type { PrismaClient } from '../../../common/persistence/prisma.js';
import type { GitChanges } from '../../../subsystem/github/IGitSource.js';
import type { SyncRun, SyncRunStatus, SyncTrigger } from '../domain/SyncRun.js';
import type { SyncTarget } from '../domain/SyncTarget.js';

export interface IGitSyncRepository {
  listSyncTargets(): Promise<SyncTarget[]>;
  lastSuccessfulSync(gitRepositoryId: string): Promise<Date | null>;
  knownShas(gitRepositoryId: string): Promise<Set<string>>;
  startRun(gitRepositoryId: string, trigger: SyncTrigger): Promise<SyncRun>;
  failInterruptedRuns(): Promise<void>;
  finishRun(
    id: string,
    status: Exclude<SyncRunStatus, 'RUNNING'>,
    error?: string,
  ): Promise<SyncRun>;
  saveChanges(gitRepositoryId: string, changes: GitChanges): Promise<void>;
  /** Returns the Group Leader, who has to fix the link. */
  markAccessLost(gitRepositoryId: string): Promise<string | null>;
}

export class PrismaGitSyncRepository implements IGitSyncRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async listSyncTargets(): Promise<SyncTarget[]> {
    const repositories = await this.prisma.git_repository.findMany({
      where: {
        link_status: 'ACTIVE',
        student_group: { project: { status: 'ACTIVE' } },
      },
      select: {
        id: true,
        full_name: true,
        group_id: true,
        student_group: {
          select: {
            project_id: true,
            project: { select: { start_date: true, end_date: true } },
          },
        },
      },
    });

    return repositories.map((repository) => ({
      repo: { gitRepositoryId: repository.id, fullName: repository.full_name },
      projectId: repository.student_group.project_id,
      groupId: repository.group_id,
      projectStartDate: repository.student_group.project.start_date,
      projectEndDate: repository.student_group.project.end_date,
    }));
  }

  async lastSuccessfulSync(gitRepositoryId: string): Promise<Date | null> {
    const rows = await this.prisma.$queryRaw<Array<{ last_synced_at: Date | null }>>`
      SELECT last_synced_at
      FROM v_repository_last_sync
      WHERE git_repository_id = ${gitRepositoryId}::uuid
    `;
    return rows[0]?.last_synced_at ?? null;
  }

  async knownShas(gitRepositoryId: string): Promise<Set<string>> {
    const commits = await this.prisma.git_commit.findMany({
      where: { git_repository_id: gitRepositoryId },
      select: { sha: true },
    });
    return new Set(commits.map((commit) => commit.sha));
  }

  async startRun(gitRepositoryId: string, trigger: SyncTrigger): Promise<SyncRun> {
    try {
      const run = await this.prisma.sync_run.create({
        data: { git_repository_id: gitRepositoryId, trigger, status: 'RUNNING' },
      });
      return toSyncRun(run);
    } catch (error) {
      if (hasPrismaCode(error, 'P2002')) {
        throw new AppError(
          'ALREADY_RUNNING',
          'A GitHub sync is already running for this repository',
        );
      }
      throw error;
    }
  }

  async failInterruptedRuns(): Promise<void> {
    await this.prisma.sync_run.updateMany({
      where: { status: 'RUNNING' },
      data: { status: 'FAILED', finished_at: new Date(), error: 'interrupted' },
    });
  }

  async finishRun(
    id: string,
    status: Exclude<SyncRunStatus, 'RUNNING'>,
    error?: string,
  ): Promise<SyncRun> {
    const run = await this.prisma.sync_run.update({
      where: { id },
      data: { status, finished_at: new Date(), error: error ?? null },
    });
    return toSyncRun(run);
  }

  async saveChanges(gitRepositoryId: string, changes: GitChanges): Promise<void> {
    await this.prisma.$transaction(async (transaction) => {
      if (changes.commits.length > 0) {
        await transaction.git_commit.createMany({
          data: changes.commits.map((commit) => ({
            git_repository_id: gitRepositoryId,
            sha: commit.sha,
            author_email: commit.authorEmail,
            author_login: commit.authorLogin,
            authored_at: commit.authoredAt,
            lines_changed: commit.linesChanged,
            is_merge: commit.isMerge,
          })),
          skipDuplicates: true,
        });
      }

      const pullRequestIds = new Map<number, string>();
      if (changes.pullRequests.length > 0) {
        await transaction.pull_request.createMany({
          data: changes.pullRequests.map((pullRequest) => ({
            git_repository_id: gitRepositoryId,
            number: pullRequest.number,
            author_login: pullRequest.authorLogin,
            opened_at: pullRequest.openedAt,
          })),
          skipDuplicates: true,
        });
        const storedPullRequests = await transaction.pull_request.findMany({
          where: {
            git_repository_id: gitRepositoryId,
            number: { in: changes.pullRequests.map((pullRequest) => pullRequest.number) },
          },
          select: { id: true, number: true },
        });
        for (const stored of storedPullRequests) {
          pullRequestIds.set(stored.number, stored.id);
        }
      }

      if (changes.reviews.length > 0) {
        await transaction.pr_review.createMany({
          data: changes.reviews.flatMap((review) => {
            const pullRequestId = pullRequestIds.get(review.prNumber);
            return pullRequestId
              ? [
                  {
                    pull_request_id: pullRequestId,
                    github_review_id: BigInt(review.githubReviewId),
                    reviewer_login: review.reviewerLogin,
                    submitted_at: review.submittedAt,
                  },
                ]
              : [];
          }),
          skipDuplicates: true,
        });
      }
    });
  }

  async markAccessLost(gitRepositoryId: string): Promise<string | null> {
    const { group_id } = await this.prisma.git_repository.update({
      where: { id: gitRepositoryId },
      data: { link_status: 'ACCESS_LOST' },
      select: { group_id: true },
    });
    const leader = await this.prisma.group_member.findFirst({
      where: { group_id, is_leader: true, status: 'ACTIVE' },
      select: { user_id: true },
    });
    return leader?.user_id ?? null;
  }
}

function toSyncRun(run: {
  id: string;
  git_repository_id: string;
  trigger: string;
  status: string;
  started_at: Date;
  finished_at: Date | null;
  error: string | null;
}): SyncRun {
  return {
    id: run.id,
    gitRepositoryId: run.git_repository_id,
    trigger: toSyncTrigger(run.trigger),
    status: toSyncRunStatus(run.status),
    startedAt: run.started_at,
    finishedAt: run.finished_at,
    error: run.error,
  };
}

function toSyncTrigger(value: string): SyncTrigger {
  if (value === 'SCHEDULED' || value === 'MANUAL') return value;
  throw new Error(`Unknown sync trigger: ${value}`);
}

function toSyncRunStatus(value: string): SyncRunStatus {
  if (value === 'RUNNING' || value === 'SUCCEEDED' || value === 'FAILED') return value;
  throw new Error(`Unknown sync run status: ${value}`);
}

function hasPrismaCode(error: unknown, code: string): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}
