import { describe, expect, it } from 'vitest';
import type { ReportGroup } from '@/api/report';
import {
  countOpenFlags,
  fillMissingActivityDays,
  groupLabelText,
  hasGroupAnalysis,
  isExcluded,
} from './report';

const group: ReportGroup = {
  groupId: 'g1',
  name: 'Group 1',
  label: 'WORK_CONCENTRATED',
  excludedIndicators: ['I5'],
  members: [
    {
      memberId: 'm1',
      name: 'Student 1',
      contributionScore: null,
      indicators: { I1: 0, I5: null },
      flag: { id: 'f1', status: 'OPEN', source: 'RULE' },
    },
    {
      memberId: 'm2',
      name: 'Student 2',
      contributionScore: null,
      indicators: { I1: null },
      flag: { id: 'f2', status: 'AWAITING_EXPLANATION', source: 'MODEL' },
    },
    {
      memberId: 'm3',
      name: 'Student 3',
      contributionScore: null,
      indicators: { I1: 0 },
      flag: { id: 'f3', status: 'CONFIRMED', source: 'RULE_AND_MODEL' },
    },
  ],
};

describe('report helpers', () => {
  it('counts only undecided flags and keeps zero distinct from missing values', () => {
    expect(countOpenFlags(group)).toBe(2);
    expect(group.members[0].indicators.I1).toBe(0);
    expect(group.members[1].indicators.I1).toBeNull();
    expect(group.members[2].indicators.I1).toBe(0);
  });

  it('uses the existing Group labels and excluded Indicator metadata', () => {
    expect(groupLabelText(group.label)).toBe('Tập trung công việc');
    expect(isExcluded(group, 'I5')).toBe(true);
    expect(isExcluded(group, 'I4')).toBe(false);
  });

  it('distinguishes an unanalyzed Group from a Group with a latest Project run', () => {
    const run = { id: 'run-1', finishedAt: '2026-12-01T10:00:00Z', mode: 'HYBRID' as const };
    expect(hasGroupAnalysis(null, run)).toBe(false);
    expect(hasGroupAnalysis(undefined, run)).toBe(true);
    expect(hasGroupAnalysis(undefined, null)).toBe(false);
  });

  it('fills only missing calendar days with zero activity', () => {
    expect(
      fillMissingActivityDays([
        { date: '2026-12-03', commits: 2, tasksDone: 0, reviews: 1 },
        { date: '2026-12-01', commits: 0, tasksDone: 1, reviews: 0 },
      ]),
    ).toEqual([
      { date: '2026-12-01', commits: 0, tasksDone: 1, reviews: 0 },
      { date: '2026-12-02', commits: 0, tasksDone: 0, reviews: 0 },
      { date: '2026-12-03', commits: 2, tasksDone: 0, reviews: 1 },
    ]);
  });
});
