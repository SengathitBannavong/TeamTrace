import type {
  CommitSnapshot,
  PullRequestSnapshot,
  ReviewSnapshot,
} from '../domain/GitSnapshots.js';
import type { IGitDataRepository } from '../repository/GitDataRepository.js';

export type { CommitSnapshot, PullRequestSnapshot, ReviewSnapshot };

export interface IGitDataQuery {
  getCommits(projectId: string): Promise<CommitSnapshot[]>;
  getPullRequests(projectId: string): Promise<PullRequestSnapshot[]>;
  getReviews(projectId: string): Promise<ReviewSnapshot[]>;
  getUnattributedRatio(groupId: string): Promise<number>;
}

export class GitDataQuery implements IGitDataQuery {
  constructor(private readonly repository: IGitDataRepository) {}

  getCommits(projectId: string): Promise<CommitSnapshot[]> {
    return this.repository.commitsOfProject(projectId);
  }

  getPullRequests(projectId: string): Promise<PullRequestSnapshot[]> {
    return this.repository.pullRequestsOfProject(projectId);
  }

  getReviews(projectId: string): Promise<ReviewSnapshot[]> {
    return this.repository.reviewsOfProject(projectId);
  }

  // BR-26: merge commits are not work, so they stay out of both sides of the ratio.
  async getUnattributedRatio(groupId: string): Promise<number> {
    const commits = (await this.repository.commitsOfGroup(groupId)).filter((c) => !c.isMerge);
    if (commits.length === 0) return 0;
    return commits.filter((c) => c.authorUserId === null).length / commits.length;
  }
}
