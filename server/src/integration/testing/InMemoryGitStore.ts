import { randomUUID } from 'node:crypto';
import { AppError } from '../../common/http/errors.js';
import type {
  CommitSnapshot,
  MemberGitActivity,
  PullRequestSnapshot,
  ReviewSnapshot,
} from '../../modules/git/domain/GitSnapshots.js';
import type { SyncRun, SyncRunStatus, SyncTrigger } from '../../modules/git/domain/SyncRun.js';
import type { SyncTarget } from '../../modules/git/domain/SyncTarget.js';
import type { IGitDataRepository } from '../../modules/git/repository/GitDataRepository.js';
import type { IGitSyncRepository } from '../../modules/git/repository/GitSyncRepository.js';
import type { IRepositoryLinkRepository } from '../../modules/git/repository/RepositoryLinkRepository.js';
import { InMemoryRepositoryLinkRepository } from '../../modules/git/testing/fakes.js';
import type {
  CommitData,
  GitChanges,
  PullRequestData,
  ReviewData,
} from '../../subsystem/github/IGitSource.js';

export type GroupPeriod = {
  projectId: string;
  projectStatus: 'ACTIVE' | 'CLOSED';
  startDate: Date;
  endDate: Date;
};

type StoredPullRequest = PullRequestData & { gitRepositoryId: string };
type StoredReview = ReviewData & { gitRepositoryId: string };

const VIETNAM_DAY = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
const dayOf = (date: Date) => VIETNAM_DAY.format(date);
const isoDay = (date: Date) => date.toISOString().slice(0, 10);

/** The git module's link fake, answering lastRun / lastSyncedAt from the sync runs like v_repository_last_sync. */
class SyncedRepositoryLinks implements IRepositoryLinkRepository {
  private readonly links = new InMemoryRepositoryLinkRepository();
  readonly rows = this.links.rows;

  constructor(private readonly runs: () => SyncRun[]) {}

  findByGroup(groupId: string) {
    return this.links.findByGroup(groupId);
  }

  isLinkedInOtherGroup(projectId: string, groupId: string, githubRepoId: number) {
    return this.links.isLinkedInOtherGroup(projectId, groupId, githubRepoId);
  }

  replace(groupId: string, githubRepoId: number, fullName: string) {
    return this.links.replace(groupId, githubRepoId, fullName);
  }

  remove(groupId: string) {
    return this.links.remove(groupId);
  }

  async lastRun(gitRepositoryId: string) {
    const run = this.runs()
      .filter((r) => r.gitRepositoryId === gitRepositoryId)
      .at(-1);
    return run ? { status: run.status, error: run.error } : null;
  }

  async lastSyncedAt(gitRepositoryId: string) {
    return (
      this.runs()
        .filter((r) => r.gitRepositoryId === gitRepositoryId && r.status === 'SUCCEEDED')
        .at(-1)?.finishedAt ?? null
    );
  }
}

/**
 * PrismaGitSyncRepository + PrismaGitDataRepository over arrays. Authors are matched like
 * v_commit_author: by linked GitHub login (no commit email claims here), else Unattributed.
 */
export class InMemoryGitStore implements IGitSyncRepository, IGitDataRepository {
  readonly runs: SyncRun[] = [];
  readonly commits: (CommitData & { gitRepositoryId: string })[] = [];
  readonly pullRequests: StoredPullRequest[] = [];
  readonly reviews: StoredReview[] = [];
  readonly links = new SyncedRepositoryLinks(() => this.runs);

  constructor(
    private readonly periodOf: (groupId: string) => GroupPeriod | null,
    private readonly userOfLogin: (login: string | null) => string | null,
  ) {}

  async listSyncTargets(): Promise<SyncTarget[]> {
    return this.links.rows.flatMap((link) => {
      const period = this.periodOf(link.groupId);
      if (link.linkStatus !== 'ACTIVE' || period?.projectStatus !== 'ACTIVE') return [];
      return [
        {
          repo: { gitRepositoryId: link.id, fullName: link.fullName },
          projectId: period.projectId,
          groupId: link.groupId,
          projectStartDate: period.startDate,
          projectEndDate: period.endDate,
        },
      ];
    });
  }

  async lastSuccessfulSync(gitRepositoryId: string) {
    return this.links.lastSyncedAt(gitRepositoryId);
  }

  async knownShas(gitRepositoryId: string) {
    return new Set(
      this.commits.filter((c) => c.gitRepositoryId === gitRepositoryId).map((c) => c.sha),
    );
  }

  async startRun(gitRepositoryId: string, trigger: SyncTrigger): Promise<SyncRun> {
    if (this.runs.some((r) => r.gitRepositoryId === gitRepositoryId && r.status === 'RUNNING')) {
      throw new AppError('ALREADY_RUNNING', 'A GitHub sync is already running for this repository');
    }
    const run: SyncRun = {
      id: randomUUID(),
      gitRepositoryId,
      trigger,
      status: 'RUNNING',
      startedAt: new Date(),
      finishedAt: null,
      error: null,
    };
    this.runs.push(run);
    return { ...run };
  }

  async failInterruptedRuns() {
    for (const run of this.runs.filter((r) => r.status === 'RUNNING')) {
      Object.assign(run, { status: 'FAILED', finishedAt: new Date(), error: 'interrupted' });
    }
  }

  async finishRun(id: string, status: Exclude<SyncRunStatus, 'RUNNING'>, error?: string) {
    const run = this.runs.find((r) => r.id === id)!;
    Object.assign(run, { status, finishedAt: new Date(), error: error ?? null });
    return { ...run };
  }

  async saveChanges(gitRepositoryId: string, changes: GitChanges) {
    const shas = await this.knownShas(gitRepositoryId);
    for (const commit of changes.commits) {
      if (!shas.has(commit.sha)) this.commits.push({ ...commit, gitRepositoryId });
    }
    const known = (number: number) =>
      this.pullRequests.some((p) => p.gitRepositoryId === gitRepositoryId && p.number === number);
    for (const pr of changes.pullRequests) {
      if (!known(pr.number)) this.pullRequests.push({ ...pr, gitRepositoryId });
    }
    for (const review of changes.reviews) {
      if (!known(review.prNumber)) continue;
      if (this.reviews.some((r) => r.githubReviewId === review.githubReviewId)) continue;
      this.reviews.push({ ...review, gitRepositoryId });
    }
  }

  leaderUserId: string | null = null;

  async markAccessLost(gitRepositoryId: string) {
    const link = this.links.rows.find((l) => l.id === gitRepositoryId);
    if (link) link.linkStatus = 'ACCESS_LOST';
    return this.leaderUserId;
  }

  async commitsOfProject(projectId: string): Promise<CommitSnapshot[]> {
    return this.commitRows().filter((c) => c.projectId === projectId);
  }

  async commitsOfGroup(groupId: string): Promise<CommitSnapshot[]> {
    return this.commitRows().filter((c) => c.groupId === groupId);
  }

  async pullRequestsOfProject(projectId: string): Promise<PullRequestSnapshot[]> {
    return this.pullRequests.flatMap((pr) => {
      const where = this.inPeriod(pr.gitRepositoryId, pr.openedAt);
      if (!where || where.projectId !== projectId) return [];
      return [
        {
          groupId: where.groupId,
          number: pr.number,
          authorUserId: this.userOfLogin(pr.authorLogin),
          day: dayOf(pr.openedAt),
        },
      ];
    });
  }

  async reviewsOfProject(projectId: string): Promise<ReviewSnapshot[]> {
    return this.reviewRows().filter((r) => r.projectId === projectId);
  }

  async activityOfMember(groupId: string, userId: string): Promise<MemberGitActivity> {
    const fullName = (repoId: string) => this.links.rows.find((l) => l.id === repoId)!.fullName;
    return {
      commits: this.commitRows()
        .filter((c) => c.groupId === groupId && c.authorUserId === userId && !c.isMerge)
        .map((c) => ({
          sha: c.sha,
          day: c.day,
          linesChanged: c.linesChanged,
          url: `https://github.com/${fullName(c.gitRepositoryId)}/commit/${c.sha}`,
        })),
      reviews: this.reviewRows()
        .filter(
          (r) =>
            r.groupId === groupId && r.reviewerUserId === userId && r.prAuthorUserId !== userId,
        )
        .map((r) => ({
          prNumber: r.prNumber,
          day: r.day,
          url: `https://github.com/${fullName(r.gitRepositoryId)}/pull/${r.prNumber}`,
        })),
    };
  }

  // BR-25: only activity dated inside the Project period counts, by the Vietnam calendar day.
  private inPeriod(gitRepositoryId: string, at: Date) {
    const link = this.links.rows.find((l) => l.id === gitRepositoryId);
    const period = link && this.periodOf(link.groupId);
    if (!link || !period) return null;
    const day = dayOf(at);
    if (day < isoDay(period.startDate) || day > isoDay(period.endDate)) return null;
    return { groupId: link.groupId, projectId: period.projectId };
  }

  private commitRows() {
    return this.commits.flatMap((c) => {
      const where = this.inPeriod(c.gitRepositoryId, c.authoredAt);
      if (!where) return [];
      return [
        {
          ...where,
          gitRepositoryId: c.gitRepositoryId,
          sha: c.sha,
          authorUserId: this.userOfLogin(c.authorLogin),
          day: dayOf(c.authoredAt),
          linesChanged: c.linesChanged,
          isMerge: c.isMerge,
        },
      ];
    });
  }

  private reviewRows() {
    return this.reviews.flatMap((r) => {
      const where = this.inPeriod(r.gitRepositoryId, r.submittedAt);
      const pr = this.pullRequests.find(
        (p) => p.gitRepositoryId === r.gitRepositoryId && p.number === r.prNumber,
      );
      if (!where || !pr) return [];
      return [
        {
          ...where,
          gitRepositoryId: r.gitRepositoryId,
          prNumber: r.prNumber,
          reviewerUserId: this.userOfLogin(r.reviewerLogin),
          prAuthorUserId: this.userOfLogin(pr.authorLogin),
          day: dayOf(r.submittedAt),
        },
      ];
    });
  }
}
