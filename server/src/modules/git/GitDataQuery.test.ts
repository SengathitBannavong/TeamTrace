import { describe, expect, it } from 'vitest';
import type { CommitSnapshot } from './domain/GitSnapshots.js';
import type { IGitDataRepository } from './repository/GitDataRepository.js';
import { GitDataQuery } from './service/GitDataQuery.js';

const commit = (over: Partial<CommitSnapshot> = {}): CommitSnapshot => ({
  groupId: 'g1',
  authorUserId: 'u1',
  day: '2026-06-10',
  linesChanged: 5,
  isMerge: false,
  ...over,
});

function makeQuery(commits: CommitSnapshot[]) {
  const repository: IGitDataRepository = {
    commitsOfProject: async () => commits,
    commitsOfGroup: async () => commits,
    pullRequestsOfProject: async () => [
      { groupId: 'g1', number: 1, authorUserId: 'u1', day: '2026-06-10' },
    ],
    reviewsOfProject: async () => [
      { groupId: 'g1', prNumber: 1, reviewerUserId: 'u2', prAuthorUserId: 'u1', day: '2026-06-11' },
    ],
    activityOfMember: async () => ({ commits: [], reviews: [] }),
  };
  return new GitDataQuery(repository);
}

describe('GitDataQuery', () => {
  it('passes attributed and unattributed commits through with day-only dates', async () => {
    const query = makeQuery([commit(), commit({ authorUserId: null })]);
    const commits = await query.getCommits('p1');
    expect(commits.map((c) => c.authorUserId)).toEqual(['u1', null]);
    expect(commits[0]).not.toHaveProperty('authoredAt');
    expect(commits[0]?.day).toBe('2026-06-10');
  });

  it('passes pull requests and reviews through', async () => {
    const query = makeQuery([]);
    expect(await query.getPullRequests('p1')).toHaveLength(1);
    expect((await query.getReviews('p1'))[0]?.reviewerUserId).toBe('u2');
  });

  it('returns 0 for a Group without commits', async () => {
    expect(await makeQuery([]).getUnattributedRatio('g1')).toBe(0);
  });

  it('returns 0 when only merge commits exist', async () => {
    const query = makeQuery([commit({ isMerge: true, authorUserId: null })]);
    expect(await query.getUnattributedRatio('g1')).toBe(0);
  });

  it('computes the unattributed share of non-merge commits', async () => {
    const query = makeQuery([
      commit(),
      commit(),
      commit(),
      commit({ authorUserId: null }),
      commit({ authorUserId: null, isMerge: true }),
    ]);
    expect(await query.getUnattributedRatio('g1')).toBe(0.25);
  });
});
