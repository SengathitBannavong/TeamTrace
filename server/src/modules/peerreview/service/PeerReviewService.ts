import type { EventBus } from '../../../common/event/EventBus.js';
import { PeerReviewDeadlineEvent } from '../../../common/event/PeerReviewDeadlineEvent.js';
import { AppError } from '../../../common/http/errors.js';
import type {
  MyPeerReviewResult,
  MyPeerReviewSubmission,
  PeerRating,
  PeerReviewProgress,
  PeerReviewRound,
  PeerReviewSubmission,
} from '../domain/PeerReview.js';
import type { IPeerReviewRepository } from '../repository/PeerReviewRepository.js';

export type OpenRoundInput = { closesAt: Date };
export type SaveDraftInput = { ratings: PeerRating[] };

export interface IPeerReviewService {
  openRound(projectId: string, actorId: string, input: OpenRoundInput): Promise<PeerReviewRound>;
  listRounds(projectId: string, actorId: string): Promise<PeerReviewRound[]>;
  extendRound(roundId: string, actorId: string, closesAt: Date): Promise<PeerReviewRound>;
  closeRound(roundId: string, actorId: string): Promise<PeerReviewRound>;
  getProgress(roundId: string, actorId: string): Promise<PeerReviewProgress>;
  getMySubmission(roundId: string, actorId: string): Promise<MyPeerReviewSubmission>;
  saveDraft(roundId: string, actorId: string, input: SaveDraftInput): Promise<PeerReviewSubmission>;
  submit(roundId: string, actorId: string): Promise<PeerReviewSubmission>;
  /** BR-14: the caller's own average per closed round, never who rated or a single score. */
  listMyResults(projectId: string, actorId: string): Promise<MyPeerReviewResult[]>;
}

// BR-14: with a single rating the average would reveal who gave it.
const MIN_RATINGS_SHOWN = 2;

const forbidden = () => new AppError('FORBIDDEN', 'You do not have access to this resource');
const notFound = () => new AppError('NOT_FOUND', 'Peer Review round not found');
const projectClosed = () =>
  new AppError('CONFLICT', 'The Project is closed', { reason: 'PROJECT_CLOSED' });
const roundClosed = () =>
  new AppError('CONFLICT', 'The Peer Review round is closed', { reason: 'PEER_REVIEW_CLOSED' });

export class PeerReviewService implements IPeerReviewService {
  constructor(
    private readonly peerReviews: IPeerReviewRepository,
    private readonly events: Pick<EventBus, 'publishAsync'>,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async openRound(
    projectId: string,
    actorId: string,
    input: OpenRoundInput,
  ): Promise<PeerReviewRound> {
    const context = await this.peerReviews.getProjectContext(projectId, actorId);
    if (!context) throw notFound();
    if (!context.isProjectInstructor) throw forbidden();
    if (context.projectStatus === 'CLOSED') throw projectClosed();
    if (input.closesAt <= this.now()) {
      throw new AppError('VALIDATION_ERROR', 'The closing deadline must be in the future', {
        fields: [{ path: ['closesAt'], message: 'Closing deadline must be in the future' }],
      });
    }
    let round: PeerReviewRound;
    try {
      round = await this.peerReviews.openRound(projectId, input.closesAt);
    } catch (err) {
      if (isUniqueConstraintError(err)) {
        throw new AppError('CONFLICT', 'A Peer Review round is already open', {
          reason: 'ROUND_ALREADY_OPEN',
        });
      }
      throw err;
    }
    await this.tellPendingReviewers('OPENED', round);
    return round;
  }

  async listRounds(projectId: string, actorId: string): Promise<PeerReviewRound[]> {
    const context = await this.peerReviews.getProjectContext(projectId, actorId);
    if (!context) throw notFound();
    if (!context.isProjectInstructor && !context.isProjectMember) {
      throw forbidden();
    }
    return this.peerReviews.listRounds(projectId);
  }

  async extendRound(roundId: string, actorId: string, closesAt: Date): Promise<PeerReviewRound> {
    const context = await this.roundContext(roundId, actorId, true);
    if (context.projectStatus === 'CLOSED') throw projectClosed();
    if (context.round.closedAt) throw roundClosed();
    if (closesAt <= this.now()) {
      throw new AppError('VALIDATION_ERROR', 'The closing deadline must be in the future', {
        fields: [{ path: ['closesAt'], message: 'Closing deadline must be in the future' }],
      });
    }
    if (closesAt <= context.round.openedAt) {
      throw new AppError('VALIDATION_ERROR', 'The closing deadline must follow the opening time', {
        fields: [{ path: ['closesAt'], message: 'Closing deadline must follow the opening time' }],
      });
    }
    const previous = context.round.closesAt.getTime();
    const round = await this.peerReviews.extendRound(roundId, closesAt);
    if (!round) throw roundClosed();
    if (round.closesAt.getTime() !== previous) await this.tellPendingReviewers('MOVED', round);
    return round;
  }

  async closeRound(roundId: string, actorId: string): Promise<PeerReviewRound> {
    const context = await this.roundContext(roundId, actorId, true);
    if (context.projectStatus === 'CLOSED') throw projectClosed();
    if (context.round.closedAt) throw roundClosed();
    const round = await this.peerReviews.closeRound(roundId, this.now());
    if (!round) throw roundClosed();
    return round;
  }

  async getProgress(roundId: string, actorId: string): Promise<PeerReviewProgress> {
    await this.roundContext(roundId, actorId, true);
    return this.peerReviews.getProgress(roundId);
  }

  async getMySubmission(roundId: string, actorId: string): Promise<MyPeerReviewSubmission> {
    const context = await this.roundContext(roundId, actorId, false);
    if (context.projectStatus === 'CLOSED') throw projectClosed();
    if (!context.reviewerMember) throw forbidden();
    const submission = await this.peerReviews.getSubmission(
      roundId,
      context.reviewerMember.memberId,
    );
    return {
      round: context.round,
      submission,
      ratees: context.groupMembers.filter(
        (member) => member.memberId !== context.reviewerMember?.memberId,
      ),
    };
  }

  async listMyResults(projectId: string, actorId: string): Promise<MyPeerReviewResult[]> {
    const context = await this.peerReviews.getProjectContext(projectId, actorId);
    if (!context?.isProjectMember) throw notFound();
    // A Student who changed Group was rated under more than one membership.
    const memberIds = await this.peerReviews.listMemberIds(projectId, actorId);
    const received = await Promise.all(
      memberIds.map((id) => this.peerReviews.getReceivedReviews(id)),
    );
    const byRound = new Map<string, { closedAt: Date; scores: number[] }>();
    for (const r of received.flat()) {
      const round = byRound.get(r.roundId) ?? { closedAt: r.roundClosedAt, scores: [] };
      round.scores.push(r.score);
      byRound.set(r.roundId, round);
    }
    return [...byRound]
      .filter(([, { scores }]) => scores.length >= MIN_RATINGS_SHOWN)
      .map(([roundId, { closedAt, scores }]) => ({
        roundId,
        closedAt,
        average: scores.reduce((sum, score) => sum + score, 0) / scores.length,
      }))
      .sort((a, b) => b.closedAt.getTime() - a.closedAt.getTime());
  }

  async saveDraft(
    roundId: string,
    actorId: string,
    input: SaveDraftInput,
  ): Promise<PeerReviewSubmission> {
    const context = await this.assertOpenStudentRound(roundId, actorId);
    this.validateRatings(context.reviewerMember!.memberId, context.groupMembers, input.ratings);
    return this.peerReviews.saveDraft(roundId, context.reviewerMember!.memberId, input.ratings);
  }

  async submit(roundId: string, actorId: string): Promise<PeerReviewSubmission> {
    const context = await this.assertOpenStudentRound(roundId, actorId);
    const submission = await this.peerReviews.getSubmission(
      roundId,
      context.reviewerMember!.memberId,
    );
    const ratings = submission?.ratings ?? [];
    this.validateCompleteSubmission(
      context.reviewerMember!.memberId,
      context.groupMembers,
      ratings,
    );
    return this.peerReviews.submit(roundId, context.reviewerMember!.memberId, ratings, this.now());
  }

  private async tellPendingReviewers(
    change: PeerReviewDeadlineEvent['change'],
    round: PeerReviewRound,
  ): Promise<void> {
    const { projectName, userIds } = await this.peerReviews.listPendingReviewers(round.id);
    await this.events.publishAsync(
      new PeerReviewDeadlineEvent(change, projectName, round.closesAt, userIds),
    );
  }

  private async roundContext(roundId: string, actorId: string, instructorOnly: boolean) {
    const context = await this.peerReviews.getRoundContext(roundId, actorId);
    if (!context) throw notFound();
    if (instructorOnly) {
      if (!context.isProjectInstructor) throw forbidden();
    }
    return context;
  }

  private async assertOpenStudentRound(roundId: string, actorId: string) {
    const context = await this.roundContext(roundId, actorId, false);
    if (context.projectStatus === 'CLOSED') throw projectClosed();
    if (!context.reviewerMember) throw forbidden();
    if (context.round.closedAt) throw roundClosed();
    if (context.round.closesAt <= this.now()) throw roundClosed();
    return context;
  }

  private validateRatings(
    reviewerMemberId: string,
    groupMembers: { memberId: string }[],
    ratings: PeerRating[],
  ): void {
    const allowed = new Set(
      groupMembers
        .map((member) => member.memberId)
        .filter((memberId) => memberId !== reviewerMemberId),
    );
    const seen = new Set<string>();
    for (const rating of ratings) {
      if (!allowed.has(rating.rateeMemberId)) {
        throw new AppError(
          'VALIDATION_ERROR',
          'Ratings must target another active member of the same Group',
          { fields: [{ path: ['ratings', 'rateeMemberId'], message: 'Invalid Group member' }] },
        );
      }
      if (seen.has(rating.rateeMemberId)) {
        throw new AppError('VALIDATION_ERROR', 'A member can be rated only once', {
          fields: [{ path: ['ratings', 'rateeMemberId'], message: 'Duplicate rating' }],
        });
      }
      seen.add(rating.rateeMemberId);
      if (!Number.isInteger(rating.score) || rating.score < 1 || rating.score > 5) {
        throw new AppError('VALIDATION_ERROR', 'Score must be an integer from 1 to 5', {
          fields: [{ path: ['ratings', 'score'], message: 'Score must be from 1 to 5' }],
        });
      }
      if (rating.comment.trim().length < 1 || rating.comment.trim().length > 1000) {
        throw new AppError('VALIDATION_ERROR', 'Comment must contain 1–1000 characters', {
          fields: [{ path: ['ratings', 'comment'], message: 'Comment is required' }],
        });
      }
    }
  }

  private validateCompleteSubmission(
    reviewerMemberId: string,
    groupMembers: { memberId: string }[],
    ratings: PeerRating[],
  ): void {
    this.validateRatings(reviewerMemberId, groupMembers, ratings);
    const rated = new Set(ratings.map((rating) => rating.rateeMemberId));
    const missing = groupMembers
      .map((member) => member.memberId)
      .filter((memberId) => memberId !== reviewerMemberId && !rated.has(memberId));
    if (missing.length > 0) {
      throw new AppError(
        'VALIDATION_ERROR',
        'A complete submission must rate every other active Group member',
        {
          fields: [
            { path: ['ratings'], message: 'Ratings are incomplete', missingMemberIds: missing },
          ],
        },
      );
    }
  }
}

const isUniqueConstraintError = (err: unknown) =>
  typeof err === 'object' &&
  err !== null &&
  'code' in err &&
  (err as { code?: string }).code === 'P2002';
