import type { PrismaClient } from '../../../common/persistence/prisma.js';
import { buildProgress } from '../domain/PeerReview.js';
import type {
  PeerReviewProgress,
  PeerReviewRound,
  PeerReviewSubmission,
  PeerReviewMember,
  PeerRating,
} from '../domain/PeerReview.js';

export type RoundContext = {
  round: PeerReviewRound;
  projectStatus: 'ACTIVE' | 'CLOSED';
  projectMemberIds: string[];
  reviewerMember: PeerReviewMember | null;
  groupMembers: PeerReviewMember[];
  isProjectInstructor: boolean;
  authorizedUserIds?: string[];
};

export type ProjectRoundContext = {
  projectStatus: 'ACTIVE' | 'CLOSED';
  isProjectInstructor: boolean;
  isProjectMember: boolean;
  instructorUserIds?: string[];
};

export interface IPeerReviewRepository {
  getProjectContext(projectId: string, actorId: string): Promise<ProjectRoundContext | null>;
  getRoundContext(roundId: string, actorId: string): Promise<RoundContext | null>;
  listRounds(projectId: string): Promise<PeerReviewRound[]>;
  openRound(projectId: string, closesAt: Date): Promise<PeerReviewRound>;
  extendRound(roundId: string, closesAt: Date): Promise<PeerReviewRound | null>;
  closeRound(roundId: string, closedAt: Date): Promise<PeerReviewRound | null>;
  getSubmission(roundId: string, reviewerMemberId: string): Promise<PeerReviewSubmission | null>;
  saveDraft(
    roundId: string,
    reviewerMemberId: string,
    ratings: PeerRating[],
  ): Promise<PeerReviewSubmission>;
  submit(
    roundId: string,
    reviewerMemberId: string,
    ratings: PeerRating[],
    submittedAt: Date,
  ): Promise<PeerReviewSubmission>;
  getProgress(roundId: string): Promise<PeerReviewProgress>;
  /** Active Group members who have not submitted in this round. */
  listPendingReviewers(roundId: string): Promise<{ projectName: string; userIds: string[] }>;
  getClosedRoundRatings(projectId: string): Promise<ClosedRoundRatingSnapshot[]>;
  getReceivedReviews(rateeMemberId: string): Promise<ReceivedPeerReview[]>;
  /** Every membership of the user in the Project's Groups, the left ones included. */
  listMemberIds(projectId: string, userId: string): Promise<string[]>;
}

// Named, with comment: only an Instructor may see this (NFR-11).
export type ReceivedPeerReview = {
  roundId: string;
  roundClosedAt: Date;
  reviewerMemberId: string;
  reviewerName: string;
  reviewerCode?: string | null;
  score: number;
  comment: string;
};

export type ClosedRoundRatingSnapshot = {
  roundId: string;
  reviewerMemberId: string;
  rateeMemberId: string;
  score: number;
};

const toRound = (row: {
  id: string;
  project_id: string;
  opened_at: Date;
  closes_at: Date;
  closed_at: Date | null;
}): PeerReviewRound => ({
  id: row.id,
  projectId: row.project_id,
  openedAt: row.opened_at,
  closesAt: row.closes_at,
  closedAt: row.closed_at,
});

export class PrismaPeerReviewRepository implements IPeerReviewRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async getProjectContext(projectId: string, actorId: string): Promise<ProjectRoundContext | null> {
    const project = await this.prisma.project.findUnique({
      where: { id: projectId },
      select: {
        status: true,
        project_instructor: { where: { user_id: actorId }, select: { user_id: true } },
        project_member: { where: { user_id: actorId }, select: { user_id: true } },
      },
    });
    if (!project) return null;
    return {
      projectStatus: project.status as 'ACTIVE' | 'CLOSED',
      isProjectInstructor: project.project_instructor.length === 1,
      isProjectMember: project.project_member.length === 1,
    };
  }

  async getRoundContext(roundId: string, actorId: string): Promise<RoundContext | null> {
    const round = await this.prisma.peer_review_round.findUnique({
      where: { id: roundId },
      include: { project: true },
    });
    if (!round) return null;

    const instructor = await this.prisma.project_instructor.findUnique({
      where: {
        project_id_user_id: { project_id: round.project_id, user_id: actorId },
      },
      select: { user_id: true },
    });
    const reviewer = await this.prisma.group_member.findFirst({
      where: {
        user_id: actorId,
        status: 'ACTIVE',
        student_group: { project_id: round.project_id },
      },
      include: { app_user: { select: { name: true } } },
    });
    const groupRows = reviewer
      ? await this.prisma.group_member.findMany({
          where: { group_id: reviewer.group_id, status: 'ACTIVE' },
          select: { id: true, user_id: true, app_user: { select: { name: true } } },
        })
      : [];
    const groupMembers = groupRows.map((member) => ({
      memberId: member.id,
      userId: member.user_id,
      name: member.app_user.name,
    }));
    const projectMemberIds = (
      await this.prisma.project_member.findMany({
        where: { project_id: round.project_id },
        select: { user_id: true },
      })
    ).map((member) => member.user_id);

    return {
      round: toRound(round),
      projectStatus: round.project.status as 'ACTIVE' | 'CLOSED',
      projectMemberIds,
      reviewerMember: reviewer
        ? {
            memberId: reviewer.id,
            userId: reviewer.user_id,
            name: reviewer.app_user.name,
          }
        : null,
      groupMembers,
      isProjectInstructor: Boolean(instructor),
    };
  }

  async listRounds(projectId: string): Promise<PeerReviewRound[]> {
    const rows = await this.prisma.peer_review_round.findMany({
      where: { project_id: projectId },
      orderBy: { opened_at: 'desc' },
    });
    return rows.map(toRound);
  }

  async openRound(projectId: string, closesAt: Date): Promise<PeerReviewRound> {
    const row = await this.prisma.peer_review_round.create({
      data: { project_id: projectId, closes_at: closesAt },
    });
    return toRound(row);
  }

  async extendRound(roundId: string, closesAt: Date): Promise<PeerReviewRound | null> {
    const existing = await this.prisma.peer_review_round.findUnique({
      where: { id: roundId },
    });
    if (!existing || existing.closed_at) return null;
    return toRound(
      await this.prisma.peer_review_round.update({
        where: { id: roundId },
        data: { closes_at: closesAt },
      }),
    );
  }

  async closeRound(roundId: string, closedAt: Date): Promise<PeerReviewRound | null> {
    const existing = await this.prisma.peer_review_round.findUnique({
      where: { id: roundId },
    });
    if (!existing || existing.closed_at) return null;
    return toRound(
      await this.prisma.peer_review_round.update({
        where: { id: roundId },
        data: { closed_at: closedAt },
      }),
    );
  }

  async getSubmission(
    roundId: string,
    reviewerMemberId: string,
  ): Promise<PeerReviewSubmission | null> {
    const row = await this.prisma.peer_review_submission.findUnique({
      where: {
        round_id_reviewer_member_id: {
          round_id: roundId,
          reviewer_member_id: reviewerMemberId,
        },
      },
      include: { peer_rating: true },
    });
    if (!row) return null;
    return {
      id: row.id,
      roundId: row.round_id,
      reviewerMemberId: row.reviewer_member_id,
      status: row.status as 'DRAFT' | 'SUBMITTED',
      submittedAt: row.submitted_at,
      ratings: row.peer_rating.map((rating) => ({
        rateeMemberId: rating.ratee_member_id,
        score: rating.score,
        comment: rating.comment,
      })),
    };
  }

  async saveDraft(
    roundId: string,
    reviewerMemberId: string,
    ratings: PeerRating[],
  ): Promise<PeerReviewSubmission> {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.peer_review_submission.upsert({
        where: {
          round_id_reviewer_member_id: {
            round_id: roundId,
            reviewer_member_id: reviewerMemberId,
          },
        },
        create: { round_id: roundId, reviewer_member_id: reviewerMemberId, status: 'DRAFT' },
        update: { status: 'DRAFT', submitted_at: null },
        include: { peer_rating: true },
      });
      await tx.peer_rating.deleteMany({ where: { submission_id: row.id } });
      await tx.peer_rating.createMany({
        data: ratings.map((rating) => ({
          submission_id: row.id,
          ratee_member_id: rating.rateeMemberId,
          score: rating.score,
          comment: rating.comment,
        })),
      });
      return {
        id: row.id,
        roundId: row.round_id,
        reviewerMemberId: row.reviewer_member_id,
        status: 'DRAFT',
        submittedAt: null,
        ratings,
      };
    });
  }

  async submit(
    roundId: string,
    reviewerMemberId: string,
    ratings: PeerRating[],
    submittedAt: Date,
  ): Promise<PeerReviewSubmission> {
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.peer_review_submission.upsert({
        where: {
          round_id_reviewer_member_id: {
            round_id: roundId,
            reviewer_member_id: reviewerMemberId,
          },
        },
        create: {
          round_id: roundId,
          reviewer_member_id: reviewerMemberId,
          status: 'SUBMITTED',
          submitted_at: submittedAt,
        },
        update: { status: 'SUBMITTED', submitted_at: submittedAt },
        include: { peer_rating: true },
      });
      await tx.peer_rating.deleteMany({ where: { submission_id: row.id } });
      await tx.peer_rating.createMany({
        data: ratings.map((rating) => ({
          submission_id: row.id,
          ratee_member_id: rating.rateeMemberId,
          score: rating.score,
          comment: rating.comment,
        })),
      });
      return {
        id: row.id,
        roundId: row.round_id,
        reviewerMemberId: row.reviewer_member_id,
        status: 'SUBMITTED',
        submittedAt,
        ratings,
      };
    });
  }

  async getProgress(roundId: string): Promise<PeerReviewProgress> {
    const round = await this.prisma.peer_review_round.findUnique({
      where: { id: roundId },
      select: {
        peer_review_submission: {
          select: { reviewer_member_id: true, status: true },
        },
        project_id: true,
      },
    });
    if (!round) throw new Error('round not found');
    const members = await this.prisma.group_member.findMany({
      where: {
        status: 'ACTIVE',
        student_group: { project_id: round.project_id },
      },
      select: {
        id: true,
        app_user: { select: { name: true, student_code: true } },
        student_group: { select: { id: true, name: true } },
      },
    });
    const submitted = new Set(
      round.peer_review_submission
        .filter((submission) => submission.status === 'SUBMITTED')
        .map((submission) => submission.reviewer_member_id),
    );
    return buildProgress(
      roundId,
      members.map((m) => ({
        memberId: m.id,
        name: m.app_user.name,
        studentCode: m.app_user.student_code,
        groupId: m.student_group.id,
        groupName: m.student_group.name,
      })),
      submitted,
    );
  }

  async listPendingReviewers(roundId: string): Promise<{ projectName: string; userIds: string[] }> {
    const { project } = await this.prisma.peer_review_round.findUniqueOrThrow({
      where: { id: roundId },
      select: { project: { select: { id: true, name: true } } },
    });
    const members = await this.prisma.group_member.findMany({
      where: {
        status: 'ACTIVE',
        student_group: { project_id: project.id },
        peer_review_submission: { none: { round_id: roundId, status: 'SUBMITTED' } },
      },
      select: { user_id: true },
    });
    return { projectName: project.name, userIds: members.map((m) => m.user_id) };
  }

  async getClosedRoundRatings(projectId: string): Promise<ClosedRoundRatingSnapshot[]> {
    const rows = await this.prisma.peer_rating.findMany({
      where: {
        peer_review_submission: {
          status: 'SUBMITTED',
          peer_review_round: { project_id: projectId, closed_at: { not: null } },
        },
      },
      select: {
        submission_id: true,
        ratee_member_id: true,
        score: true,
        peer_review_submission: {
          select: {
            reviewer_member_id: true,
            round_id: true,
          },
        },
      },
    });
    return rows.map((row) => ({
      roundId: row.peer_review_submission.round_id,
      reviewerMemberId: row.peer_review_submission.reviewer_member_id,
      rateeMemberId: row.ratee_member_id,
      score: row.score,
    }));
  }

  async listMemberIds(projectId: string, userId: string): Promise<string[]> {
    const rows = await this.prisma.group_member.findMany({
      where: { user_id: userId, student_group: { project_id: projectId } },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  async getReceivedReviews(rateeMemberId: string): Promise<ReceivedPeerReview[]> {
    const rows = await this.prisma.peer_rating.findMany({
      where: {
        ratee_member_id: rateeMemberId,
        peer_review_submission: {
          status: 'SUBMITTED',
          peer_review_round: { closed_at: { not: null } },
        },
      },
      select: {
        score: true,
        comment: true,
        peer_review_submission: {
          select: {
            round_id: true,
            reviewer_member_id: true,
            peer_review_round: { select: { closed_at: true } },
            group_member: { select: { app_user: { select: { name: true, student_code: true } } } },
          },
        },
      },
      orderBy: { created_at: 'asc' },
    });
    return rows.map(({ score, comment, peer_review_submission: s }) => ({
      roundId: s.round_id,
      roundClosedAt: s.peer_review_round.closed_at as Date,
      reviewerMemberId: s.reviewer_member_id,
      reviewerName: s.group_member.app_user.name,
      reviewerCode: s.group_member.app_user.student_code,
      score,
      comment,
    }));
  }
}
