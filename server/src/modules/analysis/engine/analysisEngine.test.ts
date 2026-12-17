import { describe, expect, it } from 'vitest';
import {
  type AnomalyScore,
  type IAnomalyDetector,
  type IndicatorMatrix,
} from '../../../subsystem/anomaly/IAnomalyDetector.js';
import { runAnalysis, type AnalysisInput } from './analysisEngine.js';
import { DEFAULT_WEIGHTS } from './contributionScore.js';
import type { ExistingFlag } from './flagLifecycle.js';
import { DEFAULT_FLAG_RULE_CONFIG } from './flagRules.js';
import type { GroupActivity, MemberActivity } from './types.js';

const projectStart = new Date('2026-01-01');
const now = new Date('2026-03-01');

// factor scales every activity metric; 1 = typical Student
const member = (
  memberId: string,
  factor = 1,
  peer: number | null = factor * 4,
): MemberActivity => ({
  memberId,
  status: 'ACTIVE',
  donePoints: 10 * factor,
  tasksDoneOnTime: 4 * factor,
  tasksDoneOrOverdue: 5,
  commitDays: 10 * factor,
  linesChanged: 100 * factor,
  reviewsOfOthers: 5 * factor,
  peerReviewAverage: peer,
});

const group = (
  groupId: string,
  factors: number[],
  sources = { doneTasks: 20, commits: 40, reviews: 10 },
): GroupActivity => ({
  groupId,
  sources,
  members: factors.map((f, i) => member(`${groupId}-m${i}`, f)),
});

const input = (groups: GroupActivity[], extra: Partial<AnalysisInput> = {}): AnalysisInput => ({
  now,
  projectStart,
  config: DEFAULT_FLAG_RULE_CONFIG,
  weights: DEFAULT_WEIGHTS,
  groups,
  existingFlags: [],
  ...extra,
});

class Stub implements IAnomalyDetector {
  constructor(
    private readonly anomalies: string[] = [],
    private readonly failure?: Error,
  ) {}
  detect(matrix: IndicatorMatrix): AnomalyScore[] {
    if (this.failure) throw this.failure;
    return matrix.map(({ memberId }) => ({
      memberId,
      score: 0.5,
      anomaly: this.anomalies.includes(memberId),
    }));
  }
}

// 6 groups of 4 = 24 eligible Students; g0 holds one low member g0-m3.
const bigProject = () => [
  group('g0', [1, 1, 1, 0.1]),
  ...[1, 2, 3, 4, 5].map((i) => group(`g${i}`, [1, 1, 1, 1])),
];

const existing = (over: Partial<ExistingFlag>): ExistingFlag => ({
  flagId: 'f1',
  memberId: 'g0-m3',
  status: 'OPEN',
  source: 'RULE',
  rules: ['LOW_SCORE'],
  decidedScore: null,
  ...over,
});

describe('runAnalysis', () => {
  it('flags a low member by rules with reasons and no label', () => {
    const out = runAnalysis(input([group('g0', [1, 1, 1, 0.1])]), new Stub());

    expect(out.mode).toBe('RULES_ONLY_FEW_STUDENTS');
    expect(out.modelAnomaly.size).toBe(0);
    const [g] = out.groups;
    expect(g.label).toBeNull();
    expect(g.actions).toHaveLength(1);
    const action = g.actions[0];
    expect(action.type).toBe('CREATE');
    if (action.type !== 'CREATE') return;
    expect(action.candidate.memberId).toBe('g0-m3');
    expect(action.candidate.source).toBe('RULE');
    expect(action.candidate.rules).toContain('LOW_SCORE');
    expect(action.candidate.reasons.length).toBeGreaterThan(0);
  });

  it('labels a project inside warm-up TOO_EARLY and raises nothing', () => {
    const out = runAnalysis(
      input([group('g0', [1, 1, 1, 0.1])], { now: new Date('2026-01-05') }),
      new Stub(),
    );
    expect(out.groups[0].label).toBe('TOO_EARLY');
    expect(out.groups[0].actions).toEqual([]);
  });

  it('labels a Group with fewer than 3 Indicators INSUFFICIENT_DATA', () => {
    const g = group('g0', [1, 1, 1, 0.1], { doneTasks: 0, commits: 0, reviews: 0 });
    g.members.forEach((m) => (m.peerReviewAverage = null)); // leaves only I2
    const out = runAnalysis(input([g]), new Stub());
    expect(out.groups[0].label).toBe('INSUFFICIENT_DATA');
    expect(out.groups[0].actions).toEqual([]);
  });

  it('never flags a work carrier and labels the Group WORK_CONCENTRATED', () => {
    const out = runAnalysis(input([group('g0', [10, 1, 1, 1])]), new Stub());
    const g = out.groups[0];
    expect(g.label).toBe('WORK_CONCENTRATED');
    const flagged = g.actions.flatMap((a) => (a.type === 'CREATE' ? [a.candidate.memberId] : []));
    expect(flagged).not.toContain('g0-m0');
  });

  it('merges a model flag with the rule flag as RULE_AND_MODEL in HYBRID mode', () => {
    const out = runAnalysis(input(bigProject()), new Stub(['g0-m3']));
    expect(out.mode).toBe('HYBRID');
    expect(out.modelAnomaly.size).toBe(24);
    const create = out.groups[0].actions.find((a) => a.type === 'CREATE');
    expect(create?.type === 'CREATE' && create.candidate.source).toBe('RULE_AND_MODEL');
  });

  it('keeps rule flags when the model fails', () => {
    const out = runAnalysis(input(bigProject()), new Stub([], new Error('boom')));
    expect(out.mode).toBe('RULES_ONLY_MODEL_FAILED');
    expect(out.modelAnomaly.size).toBe(0);
    expect(out.groups[0].actions.map((a) => a.type)).toEqual(['CREATE']);
  });

  it('auto-closes an open flag whose rules are no longer met', () => {
    const out = runAnalysis(
      input([group('g0', [1, 1, 1, 1])], { existingFlags: [existing({ memberId: 'g0-m3' })] }),
      new Stub(),
    );
    expect(out.groups[0].actions).toEqual([
      { type: 'AUTO_CLOSE', flagId: 'f1', memberId: 'g0-m3' },
    ]);
  });

  it('does not re-create a REJECTED flag for the same reason', () => {
    const rejected = existing({
      status: 'REJECTED',
      rules: ['LOW_SCORE', 'LOW_INDICATORS'],
      decidedScore: 0.13,
    });
    const out = runAnalysis(
      input([group('g0', [1, 1, 1, 0.1])], { existingFlags: [rejected] }),
      new Stub(),
    );
    expect(out.groups[0].actions.filter((a) => a.type === 'CREATE')).toEqual([]);
  });
});
