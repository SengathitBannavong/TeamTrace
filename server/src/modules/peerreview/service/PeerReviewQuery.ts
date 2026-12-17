import type {
  ClosedRoundRatingSnapshot,
  IPeerReviewRepository,
} from '../repository/PeerReviewRepository.js';

export type { ClosedRoundRatingSnapshot };

// spec/05-design.md → IPeerReviewQuery: what the analysis reads (closed rounds only).
export interface IPeerReviewQuery {
  getClosedRoundRatings(projectId: string): Promise<ClosedRoundRatingSnapshot[]>;
}

export class PeerReviewQuery implements IPeerReviewQuery {
  constructor(private readonly peerReviews: Pick<IPeerReviewRepository, 'getClosedRoundRatings'>) {}

  getClosedRoundRatings(projectId: string): Promise<ClosedRoundRatingSnapshot[]> {
    return this.peerReviews.getClosedRoundRatings(projectId);
  }
}
