import { randomUUID } from 'node:crypto';
import type {
  PeerReviewProgress,
  PeerReviewRound,
  PeerReviewSubmission,
  PeerRating,
} from '../domain/PeerReview.js';
import type {
  ClosedRoundRatingSnapshot,
  IPeerReviewRepository,
  ProjectRoundContext,
  ReceivedPeerReview,
  RoundContext,
} from '../repository/PeerReviewRepository.js';

export class InMemoryPeerReviewRepository implements IPeerReviewRepository {
  readonly projects = new Map<
    string,
    ProjectRoundContext & { memberIds: string[]; instructorUserIds?: string[] }
  >();
  readonly roundContexts = new Map<string, RoundContext>();
  readonly rounds: PeerReviewRound[] = [];
  readonly submissions: PeerReviewSubmission[] = [];

  getProjectContext(projectId: string, actorId: string): Promise<ProjectRoundContext | null> {
    const project = this.projects.get(projectId);
    if (!project) return Promise.resolve(null);
    return Promise.resolve({
      projectStatus: project.projectStatus,
      isProjectInstructor:
        project.isProjectInstructor && (project.instructorUserIds?.includes(actorId) ?? false),
      isProjectMember: project.memberIds.includes(actorId),
    });
  }

  getRoundContext(roundId: string, actorId: string): Promise<RoundContext | null> {
    const context = this.roundContexts.get(roundId);
    if (!context) return Promise.resolve(null);
    if (!context.authorizedUserIds?.includes(actorId)) {
      return Promise.resolve({
        ...context,
        reviewerMember: null,
        isProjectInstructor: false,
      });
    }
    const member = context.groupMembers.find((item) => item.userId === actorId);
    return Promise.resolve({
      ...context,
      reviewerMember: member ?? null,
      isProjectInstructor:
        context.isProjectInstructor &&
        !context.groupMembers.some((item) => item.userId === actorId),
    });
  }

  listRounds(projectId: string): Promise<PeerReviewRound[]> {
    return Promise.resolve(
      this.rounds
        .filter((round) => round.projectId === projectId)
        .sort((a, b) => b.openedAt.getTime() - a.openedAt.getTime()),
    );
  }

  openRound(projectId: string, closesAt: Date): Promise<PeerReviewRound> {
    if (this.rounds.some((round) => round.projectId === projectId && round.closedAt === null)) {
      const err = Object.assign(new Error('duplicate'), { code: 'P2002' });
      return Promise.reject(err);
    }
    const round: PeerReviewRound = {
      id: randomUUID(),
      projectId,
      openedAt: new Date('2026-10-12T03:00:00Z'),
      closesAt,
      closedAt: null,
    };
    this.rounds.push(round);
    return Promise.resolve(round);
  }

  extendRound(roundId: string, closesAt: Date): Promise<PeerReviewRound | null> {
    const round = this.rounds.find((item) => item.id === roundId && item.closedAt === null);
    if (!round) return Promise.resolve(null);
    round.closesAt = closesAt;
    return Promise.resolve({ ...round });
  }

  closeRound(roundId: string, closedAt: Date): Promise<PeerReviewRound | null> {
    const round = this.rounds.find((item) => item.id === roundId && item.closedAt === null);
    if (!round) return Promise.resolve(null);
    round.closedAt = closedAt;
    return Promise.resolve({ ...round });
  }

  getSubmission(roundId: string, reviewerMemberId: string): Promise<PeerReviewSubmission | null> {
    return Promise.resolve(
      this.submissions.find(
        (submission) =>
          submission.roundId === roundId && submission.reviewerMemberId === reviewerMemberId,
      ) ?? null,
    );
  }

  saveDraft(
    roundId: string,
    reviewerMemberId: string,
    ratings: PeerRating[],
  ): Promise<PeerReviewSubmission> {
    return Promise.resolve(this.upsert(roundId, reviewerMemberId, 'DRAFT', null, ratings));
  }

  submit(
    roundId: string,
    reviewerMemberId: string,
    ratings: PeerRating[],
    submittedAt: Date,
  ): Promise<PeerReviewSubmission> {
    return Promise.resolve(
      this.upsert(roundId, reviewerMemberId, 'SUBMITTED', submittedAt, ratings),
    );
  }

  getProgress(roundId: string): Promise<PeerReviewProgress> {
    const submitted = this.submissions
      .filter((submission) => submission.roundId === roundId && submission.status === 'SUBMITTED')
      .map((submission) => submission.reviewerMemberId);
    const context = this.roundContexts.get(roundId);
    const ids = context ? context.groupMembers.map((member) => member.memberId) : [];
    const uniqueSubmitted = [...new Set(submitted)].filter((id) => ids.includes(id));
    return Promise.resolve({
      roundId,
      totalMembers: ids.length,
      submittedMembers: uniqueSubmitted.length,
      missingMembers: (context?.groupMembers ?? [])
        .filter((member) => !uniqueSubmitted.includes(member.memberId))
        .map(({ memberId, name }) => ({ memberId, name })),
    });
  }

  getClosedRoundRatings(projectId: string): Promise<ClosedRoundRatingSnapshot[]> {
    const roundIds = new Set(
      this.rounds
        .filter((round) => round.projectId === projectId && round.closedAt !== null)
        .map((round) => round.id),
    );
    return Promise.resolve(
      this.submissions
        .filter(
          (submission) => roundIds.has(submission.roundId) && submission.status === 'SUBMITTED',
        )
        .flatMap((submission) =>
          submission.ratings.map((rating) => ({
            roundId: submission.roundId,
            reviewerMemberId: submission.reviewerMemberId,
            rateeMemberId: rating.rateeMemberId,
            score: rating.score,
          })),
        ),
    );
  }

  listMemberIds(projectId: string, userId: string): Promise<string[]> {
    const members = [...this.roundContexts.values()]
      .filter((context) => context.round.projectId === projectId)
      .flatMap((context) => context.groupMembers.filter((m) => m.userId === userId));
    return Promise.resolve([...new Set(members.map((m) => m.memberId))]);
  }

  getReceivedReviews(rateeMemberId: string): Promise<ReceivedPeerReview[]> {
    return Promise.resolve(
      this.submissions
        .filter((submission) => submission.status === 'SUBMITTED')
        .flatMap((submission) => {
          const closedAt = this.rounds.find((r) => r.id === submission.roundId)?.closedAt;
          if (!closedAt) return [];
          return submission.ratings
            .filter((rating) => rating.rateeMemberId === rateeMemberId)
            .map((rating) => ({
              roundId: submission.roundId,
              roundClosedAt: closedAt,
              reviewerMemberId: submission.reviewerMemberId,
              reviewerName: submission.reviewerMemberId,
              score: rating.score,
              comment: rating.comment,
            }));
        }),
    );
  }

  private upsert(
    roundId: string,
    reviewerMemberId: string,
    status: 'DRAFT' | 'SUBMITTED',
    submittedAt: Date | null,
    ratings: PeerRating[],
  ): PeerReviewSubmission {
    const existing = this.submissions.find(
      (submission) =>
        submission.roundId === roundId && submission.reviewerMemberId === reviewerMemberId,
    );
    if (existing) {
      existing.status = status;
      existing.submittedAt = submittedAt;
      existing.ratings = ratings.map((rating) => ({ ...rating }));
      return existing;
    }
    const submission: PeerReviewSubmission = {
      id: `submission-${this.submissions.length + 1}`,
      roundId,
      reviewerMemberId,
      status,
      submittedAt,
      ratings: ratings.map((rating) => ({ ...rating })),
    };
    this.submissions.push(submission);
    return submission;
  }
}
