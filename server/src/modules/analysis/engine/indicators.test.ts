import { describe, expect, it } from 'vitest';
import { computeIndicators } from './indicators.js';
import type { GroupActivity, MemberActivity } from './types.js';

const member = (memberId: string, overrides: Partial<MemberActivity> = {}): MemberActivity => ({
  memberId,
  status: 'ACTIVE',
  donePoints: 0,
  tasksDoneOnTime: 0,
  tasksDoneOrOverdue: 0,
  commitDays: 0,
  linesChanged: 0,
  reviewsOfOthers: 0,
  peerReviewAverage: null,
  ...overrides,
});

const group = (members: MemberActivity[], sources = { doneTasks: 5, commits: 10, reviews: 4 }) =>
  ({ groupId: 'g1', sources, members }) satisfies GroupActivity;

const valuesOf = (g: GroupActivity, code: 'I1' | 'I2' | 'I3' | 'I4' | 'I5' | 'I6') => {
  const result = computeIndicators(g);
  return Object.fromEntries([...result.members].map(([id, v]) => [id, v[code]]));
};

describe('computeIndicators: multiples of Fair Share (BR-15)', () => {
  it('I1 divides Complexity Points of Done Tasks by the Group mean', () => {
    const g = group([member('a', { donePoints: 12 }), member('b', { donePoints: 6 }), member('c')]);
    expect(valuesOf(g, 'I1')).toEqual({ a: 2, b: 1, c: 0 });
  });

  it('I2 uses the on-time ratio; a Student with no Done or overdue Task gets 1.0 and is left out of the mean', () => {
    const g = group([
      member('a', { tasksDoneOnTime: 4, tasksDoneOrOverdue: 4 }),
      member('b', { tasksDoneOnTime: 1, tasksDoneOrOverdue: 2 }),
      member('c', { tasksDoneOnTime: 0, tasksDoneOrOverdue: 0 }),
    ]);
    const i2 = valuesOf(g, 'I2');
    expect(i2.a).toBeCloseTo(1 / 0.75);
    expect(i2.b).toBeCloseTo(0.5 / 0.75);
    expect(i2.c).toBe(1);
  });

  it('I3 counts days with a commit', () => {
    const g = group([member('a', { commitDays: 9 }), member('b', { commitDays: 3 })]);
    expect(valuesOf(g, 'I3')).toEqual({ a: 1.5, b: 0.5 });
  });

  it('I4 counts lines changed', () => {
    const g = group([
      member('a', { linesChanged: 100 }),
      member('b', { linesChanged: 300 }),
      member('c', { linesChanged: 200 }),
    ]);
    expect(valuesOf(g, 'I4')).toEqual({ a: 0.5, b: 1.5, c: 1 });
  });

  it("I5 counts reviews of other members' PRs", () => {
    const g = group([member('a', { reviewsOfOthers: 0 }), member('b', { reviewsOfOthers: 4 })]);
    expect(valuesOf(g, 'I5')).toEqual({ a: 0, b: 2 });
  });

  it('I6 uses the average Peer Review score; a Student with no Submitted rating gets 1.0 and is left out of the mean', () => {
    const g = group([
      member('a', { peerReviewAverage: 4.5 }),
      member('b', { peerReviewAverage: 1.5 }),
      member('c', { peerReviewAverage: null }),
    ]);
    expect(valuesOf(g, 'I6')).toEqual({ a: 1.5, b: 0.5, c: 1 });
  });

  it('gives every member exactly one Fair Share when the Group has data but all counted values are 0', () => {
    const g = group([
      member('a', { tasksDoneOnTime: 0, tasksDoneOrOverdue: 2 }),
      member('b', { tasksDoneOnTime: 0, tasksDoneOrOverdue: 1 }),
    ]);
    expect(valuesOf(g, 'I2')).toEqual({ a: 1, b: 1 });
  });
});

describe('computeIndicators: Students who left the Group', () => {
  it('are not counted in Fair Share and get no Indicators', () => {
    const g = group([
      member('a', { donePoints: 4 }),
      member('b', { donePoints: 2 }),
      member('gone', { status: 'LEFT', donePoints: 30 }),
    ]);
    const result = computeIndicators(g);
    expect(result.members.has('gone')).toBe(false);
    expect(valuesOf(g, 'I1')).toEqual({ a: 4 / 3, b: 2 / 3 });
  });
});

describe('computeIndicators: missing data (FR22)', () => {
  it('drops an Indicator only when the whole Group has no source record', () => {
    const g = group([member('a', { donePoints: 3, peerReviewAverage: 4 }), member('b')], {
      doneTasks: 1,
      commits: 0,
      reviews: 0,
    });
    const result = computeIndicators(g);
    expect(result.dropped).toEqual(['I2', 'I3', 'I4', 'I5']);
    expect(result.available).toEqual(['I1', 'I6']);
    expect(result.members.get('a')).toMatchObject({ I3: null, I4: null, I5: null, I2: null });
  });

  it('treats 0 as data when the Group has source records', () => {
    const g = group([member('a', { commitDays: 5, linesChanged: 50 }), member('b')]);
    const result = computeIndicators(g);
    expect(result.available).toContain('I3');
    expect(result.members.get('b')).toMatchObject({ I3: 0, I4: 0 });
  });

  it('drops I6 when no member received a Submitted rating', () => {
    const result = computeIndicators(group([member('a'), member('b')]));
    expect(result.dropped).toContain('I6');
  });

  it('drops every Indicator for a Group with no active member', () => {
    const result = computeIndicators(group([member('gone', { status: 'LEFT', donePoints: 5 })]));
    expect(result.members.size).toBe(0);
    expect(result.available).toEqual([]);
  });
});
