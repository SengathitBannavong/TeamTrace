import { describe, expect, it } from 'vitest';
import type { ProjectRoster } from '../../project/service/GroupService.js';
import type { TaskSnapshot } from '../../task/service/TaskQuery.js';
import { buildGroupActivity } from './analysisInput.js';

const NOW = new Date('2026-10-12T00:00:00Z');
const [g1, g2] = ['g1', 'g2'];

const roster: ProjectRoster = {
  status: 'ACTIVE',
  startDate: new Date('2026-09-01T00:00:00Z'),
  instructorUserIds: [],
  groups: [
    {
      groupId: g1,
      members: [
        { memberId: 'ann-old', userId: 'ann', status: 'LEFT' },
        { memberId: 'ann-new', userId: 'ann', status: 'ACTIVE' },
        { memberId: 'bob', userId: 'bob', status: 'ACTIVE' },
      ],
    },
    { groupId: g2, members: [{ memberId: 'cid', userId: 'cid', status: 'ACTIVE' }] },
  ],
};

const task = (
  assigneeUserId: string,
  status: TaskSnapshot['status'],
  deadline: string,
  doneAt: string | null,
  groupId = g1,
): TaskSnapshot => ({
  id: `${assigneeUserId}-${deadline}-${status}`,
  groupId,
  assigneeUserId,
  complexityPoints: 3,
  deadline: new Date(deadline),
  status,
  doneAt: doneAt ? new Date(doneAt) : null,
  history: [],
});

const commit = (authorUserId: string, day: string, isMerge = false, groupId = g1) => ({
  groupId,
  authorUserId,
  day,
  linesChanged: 10,
  isMerge,
});

const review = (reviewerUserId: string | null, prAuthorUserId: string | null, groupId = g1) => ({
  groupId,
  prNumber: 1,
  reviewerUserId,
  prAuthorUserId,
  day: '2026-09-20',
});

const [group1, group2] = buildGroupActivity({
  roster,
  now: NOW,
  tasks: [
    task('ann', 'DONE', '2026-09-30', '2026-09-29'),
    task('ann', 'DONE', '2026-09-30', '2026-10-02'),
    task('ann', 'IN_PROGRESS', '2026-10-01', null),
    task('ann', 'TODO', '2026-12-01', null),
    task('bob', 'DONE', '2026-09-30', '2026-09-30', g2),
  ],
  commits: [
    commit('ann', '2026-09-10'),
    commit('ann', '2026-09-10'),
    commit('ann', '2026-09-11'),
    commit('ann', '2026-09-12', true),
    commit('bob', '2026-09-10', false, g2),
  ],
  reviews: [
    review('bob', 'ann'),
    review('ann', 'ann'),
    review(null, 'bob'),
    review('cid', 'x', g2),
  ],
  ratings: [
    { roundId: 'r', reviewerMemberId: 'bob', rateeMemberId: 'ann-new', score: 4 },
    { roundId: 'r', reviewerMemberId: 'bob', rateeMemberId: 'ann-new', score: 2 },
    { roundId: 'r', reviewerMemberId: 'x', rateeMemberId: 'cid', score: 5 },
  ],
});

const member = (id: string) => group1!.members.find((m) => m.memberId === id)!;

describe('buildGroupActivity', () => {
  it('gives the activity of a Student who left and rejoined to the ACTIVE row only', () => {
    expect(member('ann-new')).toMatchObject({ donePoints: 6, commitDays: 2, linesChanged: 30 });
    expect(member('ann-old')).toMatchObject({
      donePoints: 0,
      commitDays: 0,
      linesChanged: 0,
      reviewsOfOthers: 0,
      peerReviewAverage: null,
    });
  });

  it('counts on-time Tasks and overdue unfinished ones, not Tasks still before their deadline', () => {
    expect(member('ann-new')).toMatchObject({ tasksDoneOnTime: 1, tasksDoneOrOverdue: 3 });
  });

  it('ignores merge commits and other Groups (BR-25)', () => {
    expect(group1!.sources).toEqual({ doneTasks: 2, commits: 3, reviews: 2 });
    expect(group2!.sources).toEqual({ doneTasks: 1, commits: 1, reviews: 1 });
  });

  it('never counts a review of your own PR, and keeps unattributed reviews for the Group only', () => {
    expect(member('bob').reviewsOfOthers).toBe(1);
    expect(member('ann-new').reviewsOfOthers).toBe(0);
  });

  it('averages Peer Review scores received inside the Group', () => {
    expect(member('ann-new').peerReviewAverage).toBe(3);
    expect(member('bob').peerReviewAverage).toBeNull();
    expect(group2!.members[0]!.peerReviewAverage).toBe(5);
  });
});
