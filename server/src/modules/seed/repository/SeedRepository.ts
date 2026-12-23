import { createPrisma, type PrismaClient } from '../../../common/persistence/prisma.js';
import { DEFAULT_WEIGHTS } from '../../analysis/engine/contributionScore.js';
import type { FlagStatus } from '../../analysis/engine/flagLifecycle.js';
import type { IProjectArchiver, ProjectArchive } from '../domain/archiveAnalysis.js';
import type { Dataset } from '../domain/Dataset.js';

export interface ISeedRepository {
  /** Removes earlier seed data (accounts on `emailDomain` and their Projects), then writes `data`. */
  replace(data: Dataset, passwordHash: string, emailDomain: string): Promise<void>;
}

type FlagRow = {
  id: string;
  memberId: string;
  status: FlagStatus;
  version: number;
  contributionScore: number | null;
};
type Latest = { score: number | null; values: { code: string; value: number }[] };

/** The analysis module's own stores, passed in by seed.ts, so archived results are saved as usual. */
export type AnalysisStores = {
  runs: {
    startRun(projectId: string, trigger: 'MANUAL', userId: string): Promise<{ id: string }>;
    saveRun(runId: string, projectId: string, output: ProjectArchive['output']): Promise<unknown>;
  };
  flags: {
    listByProject(projectId: string): Promise<FlagRow[]>;
    latestIndicators(memberId: string): Promise<Latest>;
    transition(change: {
      flagId: string;
      version: number;
      from: FlagStatus;
      to: FlagStatus;
      actorId: string;
      reason: string;
      score: number | null;
      indicators: Latest['values'];
    }): Promise<boolean>;
  };
};

export class PrismaSeedRepository implements ISeedRepository, IProjectArchiver {
  private constructor(
    private readonly prisma: PrismaClient,
    private readonly stores: AnalysisStores,
  ) {}

  static connect(
    databaseUrl: string,
    stores: (prisma: PrismaClient) => AnalysisStores,
  ): PrismaSeedRepository {
    const prisma = createPrisma(databaseUrl);
    return new PrismaSeedRepository(prisma, stores(prisma));
  }

  disconnect(): Promise<void> {
    return this.prisma.$disconnect();
  }

  async replace(data: Dataset, passwordHash: string, emailDomain: string): Promise<void> {
    await this.prisma.$transaction(
      async (tx) => {
        const seedUsers = { email: { endsWith: `@${emailDomain}` } };
        const ids = (await tx.app_user.findMany({ where: seedUsers, select: { id: true } })).map(
          (u) => u.id,
        );
        await tx.notification.deleteMany({ where: { user_id: { in: ids } } });
        await tx.project.deleteMany({
          where: { project_instructor: { some: { user_id: { in: ids } } } },
        });
        await tx.linked_github_account.deleteMany({ where: { user_id: { in: ids } } });
        await tx.app_user.deleteMany({ where: seedUsers });

        await tx.app_user.createMany({
          data: data.users.map((u) => ({
            id: u.id,
            name: u.name,
            email: u.email,
            password_hash: passwordHash,
            role: u.role,
            student_code: u.studentCode,
          })),
        });
        await tx.linked_github_account.createMany({
          data: data.users
            .filter((u) => u.githubUserId !== null)
            .map((u) => ({
              user_id: u.id,
              github_user_id: BigInt(u.githubUserId!),
              github_login: u.githubLogin!,
            })),
        });

        await tx.project.createMany({
          data: data.projects.map((p) => ({
            id: p.id,
            name: p.name,
            term: p.term,
            course_code: p.courseCode,
            class_code: p.classCode,
            start_date: p.startDate,
            end_date: p.endDate,
            join_code: p.joinCode,
            grouping_locked: p.groupingLocked,
          })),
        });
        await tx.project_instructor.createMany({
          data: data.projects.map((p) => ({ project_id: p.id, user_id: p.instructorId })),
        });
        await tx.project_indicator_weight.createMany({
          data: data.projects.flatMap((p) =>
            Object.entries(DEFAULT_WEIGHTS).map(([code, weight]) => ({
              project_id: p.id,
              indicator_code: code,
              weight,
            })),
          ),
        });

        const projectOfGroup = new Map(data.groups.map((g) => [g.id, g.projectId]));
        await tx.student_group.createMany({
          data: data.groups.map((g) => ({
            id: g.id,
            project_id: g.projectId,
            name: g.name,
            topic: g.topic,
            description: g.description,
            document_url: g.documentUrl,
          })),
        });
        await tx.project_member.createMany({
          data: [
            ...data.members.map((m) => ({ ...m, projectId: projectOfGroup.get(m.groupId)! })),
            ...data.ungrouped,
          ].map((m) => ({
            project_id: m.projectId,
            user_id: m.userId,
            data_notice_confirmed_at: m.joinedAt,
          })),
        });
        await tx.group_member.createMany({
          data: data.members.map((m) => ({
            id: m.id,
            group_id: m.groupId,
            user_id: m.userId,
            is_leader: m.isLeader,
            joined_at: m.joinedAt,
          })),
        });

        await tx.task.createMany({
          data: data.tasks.map((t) => ({
            id: t.id,
            group_id: t.groupId,
            assignee_member_id: t.assigneeMemberId,
            title: t.title,
            deadline: t.deadline,
            complexity_points: t.complexityPoints,
            status: t.status,
            done_at: t.doneAt,
            created_at: t.createdAt,
          })),
        });
        await tx.task_status_log.createMany({
          data: data.taskStatusLogs.map((l) => ({
            id: l.id,
            task_id: l.taskId,
            from_status: l.fromStatus,
            to_status: l.toStatus,
            actor_id: l.actorId,
            changed_at: l.changedAt,
          })),
        });

        await tx.git_repository.createMany({
          data: data.repositories.map((r) => ({
            id: r.id,
            group_id: r.groupId,
            github_repo_id: BigInt(r.githubRepoId),
            full_name: r.fullName,
          })),
        });
        await tx.sync_run.createMany({
          data: data.repositories.map((r) => ({
            git_repository_id: r.id,
            trigger: 'SCHEDULED',
            status: 'SUCCEEDED',
            started_at: r.syncedAt,
            finished_at: r.syncedAt,
          })),
        });
        await tx.git_commit.createMany({
          data: data.commits.map((c) => ({
            id: c.id,
            git_repository_id: c.repositoryId,
            sha: c.sha,
            author_email: c.authorEmail,
            author_login: c.authorLogin,
            authored_at: c.authoredAt,
            lines_changed: c.linesChanged,
            is_merge: c.isMerge,
          })),
        });
        await tx.pull_request.createMany({
          data: data.pullRequests.map((p) => ({
            id: p.id,
            git_repository_id: p.repositoryId,
            number: p.number,
            author_login: p.authorLogin,
            opened_at: p.openedAt,
          })),
        });
        await tx.pr_review.createMany({
          data: data.prReviews.map((r) => ({
            id: r.id,
            pull_request_id: r.pullRequestId,
            github_review_id: BigInt(r.githubReviewId),
            reviewer_login: r.reviewerLogin,
            submitted_at: r.submittedAt,
          })),
        });

        await tx.peer_review_round.createMany({
          data: data.peerReviewRounds.map((r) => ({
            id: r.id,
            project_id: r.projectId,
            opened_at: r.openedAt,
            closes_at: r.closesAt,
            closed_at: r.closedAt,
          })),
        });
        await tx.peer_review_submission.createMany({
          data: data.peerReviewSubmissions.map((s) => ({
            id: s.id,
            round_id: s.roundId,
            reviewer_member_id: s.reviewerMemberId,
            status: 'SUBMITTED',
            submitted_at: s.submittedAt,
          })),
        });
        await tx.peer_rating.createMany({
          data: data.peerRatings.map((r) => ({
            submission_id: r.submissionId,
            ratee_member_id: r.rateeMemberId,
            score: r.score,
            comment: r.comment,
          })),
        });
        await tx.instructor_feedback.createMany({
          data: data.feedback.map((f) => ({
            id: f.id,
            group_id: f.groupId,
            student_id: f.studentId,
            instructor_id: f.instructorId,
            content: f.content,
            created_at: f.createdAt,
          })),
        });
      },
      { timeout: 60_000 },
    );
  }

  async archive(archive: ProjectArchive): Promise<void> {
    const { projectId, instructorId, closedAt, output, freeRiderIds } = archive;
    const { runs, flags } = this.stores;
    const run = await runs.startRun(projectId, 'MANUAL', instructorId);
    await runs.saveRun(run.id, projectId, output);

    for (const flag of await flags.listByProject(projectId)) {
      const confirmed = freeRiderIds.has(flag.memberId);
      const latest = await flags.latestIndicators(flag.memberId);
      await flags.transition({
        flagId: flag.id,
        version: flag.version,
        from: flag.status,
        to: confirmed ? 'CONFIRMED' : 'REJECTED',
        actorId: instructorId,
        reason: confirmed
          ? 'Đã trao đổi với Student: gần như không tham gia trong cả kỳ.'
          : 'Student phụ trách tài liệu nên ít commit; Task và Peer Review đều tốt.',
        score: latest.score ?? flag.contributionScore,
        indicators: latest.values,
      });
      if (confirmed) {
        await this.prisma.group_member.update({
          where: { id: flag.memberId },
          data: { is_free_rider: true },
        });
      }
    }

    // The rows above were written now; the Project ended in the past.
    const inProject = { group_member: { student_group: { project_id: projectId } } };
    await this.prisma.$transaction([
      this.prisma.analysis_run.update({
        where: { id: run.id },
        data: { started_at: closedAt, finished_at: closedAt },
      }),
      this.prisma.contribution_flag.updateMany({
        where: inProject,
        data: { created_at: closedAt },
      }),
      this.prisma.flag_event.updateMany({
        where: { contribution_flag: inProject, actor_id: null },
        data: { occurred_at: closedAt },
      }),
      this.prisma.flag_event.updateMany({
        where: { contribution_flag: inProject, actor_id: { not: null } },
        data: { occurred_at: new Date(+closedAt + 24 * 3_600_000) },
      }),
      this.prisma.project.update({ where: { id: projectId }, data: { status: 'CLOSED' } }),
    ]);
  }
}
