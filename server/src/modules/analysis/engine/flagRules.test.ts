import { describe, expect, it } from 'vitest';
import type { GroupScores } from './contributionScore.js';
import { evaluateRules, type FlagRuleConfig, formatScore } from './flagRules.js';
import { INDICATOR_CODES, type GroupIndicators, type IndicatorValues } from './types.js';

const start = new Date('2026-01-01T00:00:00Z');
const day = 24 * 60 * 60 * 1000;
const after = (days: number) => new Date(start.getTime() + days * day);

const values = (o: Partial<IndicatorValues> = {}): IndicatorValues => ({
  I1: 1,
  I2: 1,
  I3: 1,
  I4: 1,
  I5: 1,
  I6: 1,
  ...o,
});

// One member 'a' with the given indicator values and score.
const run = (
  v: Partial<IndicatorValues>,
  score: number | null,
  extra: {
    insufficientData?: boolean;
    doneTasks?: number;
    now?: Date;
    config?: FlagRuleConfig;
  } = {},
) => {
  const indicators: GroupIndicators = {
    groupId: 'g1',
    available: [...INDICATOR_CODES],
    dropped: [],
    members: new Map([['a', values(v)]]),
  };
  const scores: GroupScores = {
    groupId: 'g1',
    insufficientData: extra.insufficientData ?? false,
    dropped: [],
    effectiveWeights: {},
    scores: new Map([['a', score]]),
  };
  return evaluateRules({
    indicators,
    scores,
    doneTasks: extra.doneTasks ?? 10,
    projectStart: start,
    now: extra.now ?? after(30),
    config: extra.config,
  });
};

const rulesOf = (r: ReturnType<typeof run>) => r.flags[0]?.rules ?? [];

describe('status (BR-17, BR-19)', () => {
  it('INSUFFICIENT_DATA wins over everything', () => {
    const r = run({}, null, { insufficientData: true, doneTasks: 0, now: start });
    expect(r).toEqual({ groupId: 'g1', status: 'INSUFFICIENT_DATA', flags: [] });
  });

  it('TOO_EARLY 13 days after start, eligible at exactly 14', () => {
    expect(run({}, 0.1, { now: after(13) }).status).toBe('TOO_EARLY');
    expect(run({}, 0.1, { now: after(13) }).flags).toEqual([]);
    expect(run({}, 0.1, { now: after(14) }).status).toBe('ELIGIBLE');
  });

  it('TOO_EARLY with 4 done tasks, eligible at 5', () => {
    expect(run({}, 0.1, { doneTasks: 4 }).status).toBe('TOO_EARLY');
    expect(run({}, 0.1, { doneTasks: 5 }).status).toBe('ELIGIBLE');
  });
});

describe('LOW_SCORE (rule 1)', () => {
  it('does not fire at score = k, fires just below', () => {
    expect(run({}, 0.5).flags).toEqual([]);
    expect(rulesOf(run({}, 0.25))).toEqual(['LOW_SCORE']);
  });

  it('honours a custom k', () => {
    const config = { k: 0.75, warmUpWeeks: 2, minTaskDone: 5 };
    expect(rulesOf(run({}, 0.5, { config }))).toEqual(['LOW_SCORE']);
    expect(run({}, 0.75, { config }).flags).toEqual([]);
  });

  it('never flags score >= 1.0 even with low indicators', () => {
    const low = { I1: 0, I2: 0, I3: 0, I4: 0, I6: 3 };
    expect(run(low, 1).flags).toEqual([]);
    expect(run(low, 1.5).flags).toEqual([]);
  });

  it('skips a member whose score is null', () => {
    expect(run({ I1: 0, I2: 0, I3: 0, I4: 0 }, null).flags).toEqual([]);
  });
});

describe('LOW_INDICATORS (rule 2)', () => {
  it('fires with exactly 3 of I1-I4 below k', () => {
    expect(rulesOf(run({ I1: 0.25, I2: 0.25, I3: 0.25, I4: 1.5 }, 0.9))).toEqual([
      'LOW_INDICATORS',
    ]);
  });

  it('does not fire with only 2 low', () => {
    expect(run({ I1: 0.25, I2: 0.25, I3: 1, I4: 1 }, 0.9).flags).toEqual([]);
  });

  it('an indicator equal to k is not low', () => {
    expect(run({ I1: 0.25, I2: 0.25, I3: 0.5, I4: 1.5 }, 0.9).flags).toEqual([]);
  });

  it('dropped indicators do not count as low', () => {
    expect(run({ I1: 0.25, I2: 0.25, I3: null, I4: null, I6: 0.25 }, 0.9).flags).toEqual([]);
    expect(rulesOf(run({ I1: 0.25, I2: 0.25, I3: 0.25, I4: null, I6: null }, 0.9))).toEqual([
      'LOW_INDICATORS',
    ]);
  });
});

describe('PEER_GAP (rule 3)', () => {
  it('fires at a gap of exactly 0.5, not at 0.49', () => {
    expect(rulesOf(run({ I6: 1.5 }, 0.9))).toEqual(['PEER_GAP']);
    expect(rulesOf(run({ I6: 0.5 }, 0.9))).toEqual(['PEER_GAP']);
    expect(run({ I6: 1.49 }, 0.9).flags).toEqual([]);
  });

  it('does not fire when I6 is null', () => {
    expect(run({ I6: null, I1: 3 }, 0.9).flags).toEqual([]);
  });

  it('does not fire when I1-I4 are all null', () => {
    expect(run({ I1: null, I2: null, I3: null, I4: null, I6: 3 }, 0.9).flags).toEqual([]);
  });

  it('uses the mean of non-null I1-I4 only', () => {
    expect(rulesOf(run({ I1: 0.25, I2: 0.25, I3: null, I4: null, I6: 1 }, 0.9))).toEqual([
      'PEER_GAP',
    ]);
  });
});

describe('combined flags and reasons', () => {
  it('lists every fired rule in one flag with real numbers', () => {
    const r = run({ I1: 0.25, I2: 0.25, I3: 0.25, I4: 1, I6: 1.5 }, 0.25);
    expect(r.flags).toHaveLength(1);
    const flag = r.flags[0]!;
    expect(flag.memberId).toBe('a');
    expect(flag.score).toBe(0.25);
    expect(flag.rules).toEqual(['LOW_SCORE', 'LOW_INDICATORS', 'PEER_GAP']);
    expect(flag.reasons).toEqual([
      'Contribution Score 0.25, dưới ngưỡng 0.5',
      'I1, I2, I3 dưới 0.5',
      'Peer Review (I6 1.50) cao hơn nhiều so với trung bình I1–I4 (0.44)',
    ]);
  });

  it('says when Peer Review is far below the work', () => {
    const r = run({ I1: 1, I2: 1, I3: 1, I4: 1, I6: 0.4 }, 0.9);
    expect(r.flags[0]!.reasons).toEqual([
      'Peer Review (I6 0.40) thấp hơn nhiều so với trung bình I1–I4 (1.00)',
    ]);
  });

  it('omits members with no fired rule', () => {
    expect(run({}, 0.75).flags).toEqual([]);
  });
});

describe('formatScore', () => {
  it('rounds through the 3 stored decimals, so the explanation matches the score on screen', () => {
    expect(formatScore(0.3946)).toBe((0.395).toFixed(2));
    expect(formatScore(0.107)).toBe('0.11');
  });
});
