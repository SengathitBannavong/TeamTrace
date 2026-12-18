import type {
  ClosedRoundRatingSnapshot,
  IPeerReviewRepository,
  ReceivedPeerReview,
} from '../repository/PeerReviewRepository.js';

export type { ClosedRoundRatingSnapshot, ReceivedPeerReview };

// spec/05-design.md → IPeerReviewQuery: what the analysis and the report read (closed rounds only).
export interface IPeerReviewQuery {
  getClosedRoundRatings(projectId: string): Promise<ClosedRoundRatingSnapshot[]>;
  getReceivedReviews(rateeMemberId: string): Promise<ReceivedPeerReview[]>;
}

export class PeerReviewQuery implements IPeerReviewQuery {
  constructor(
    private readonly peerReviews: Pick<
      IPeerReviewRepository,
      'getClosedRoundRatings' | 'getReceivedReviews'
    >,
  ) {}

  getClosedRoundRatings(projectId: string): Promise<ClosedRoundRatingSnapshot[]> {
    return this.peerReviews.getClosedRoundRatings(projectId);
  }

  getReceivedReviews(rateeMemberId: string): Promise<ReceivedPeerReview[]> {
    return this.peerReviews.getReceivedReviews(rateeMemberId);
  }
}
