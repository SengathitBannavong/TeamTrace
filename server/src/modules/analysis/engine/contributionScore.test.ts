import { describe, expect, it } from 'vitest';
import { DEFAULT_WEIGHTS, redistributeWeights, scoreGroup } from './contributionScore.js';
import { INDICATOR_CODES, type GroupIndicators, type IndicatorValues } from './types.js';

const values = (overrides: Partial<IndicatorValues> = {}): IndicatorValues => ({
  I1: 1,
  I2: 1,
  I3: 1,
  I4: 1,
  I5: 1,
  I6: 1,
  ...overrides,
});

const indicators = (
  members: Record<string, IndicatorValues>,
  dropped: GroupIndicators['dropped'] = [],
): GroupIndicators => ({
  groupId: 'g1',
  available: INDICATOR_CODES.filter((c) => !dropped.includes(c)),
  dropped,
  members: new Map(Object.entries(members)),
});

describe('scoreGroup: weighted mean (BR-16, BR-20)', () => {
  it('uses the default weights 25/15/15/15/10/20', () => {
    const result = scoreGroup(
      indicators({ a: values({ I1: 2, I2: 0, I3: 0, I4: 0, I5: 0, I6: 0 }), b: values() }),
    );
    expect(result.insufficientData).toBe(false);
    expect(result.scores.get('a')).toBeCloseTo(0.5);
    expect(result.scores.get('b')).toBeCloseTo(1);
  });

  it("uses the Instructor's weights when given", () => {
    const weights = { I1: 50, I2: 10, I3: 10, I4: 10, I5: 10, I6: 10 };
    const result = scoreGroup(indicators({ a: values({ I1: 0 }) }), weights);
    expect(result.scores.get('a')).toBeCloseTo(0.5);
  });

  it('gives a member at Fair Share on every Indicator a score of 1.0', () => {
    expect(scoreGroup(indicators({ a: values() })).scores.get('a')).toBeCloseTo(1);
  });
});

describe('scoreGroup: dropped Indicators (FR22)', () => {
  it('redistributes the weight of dropped Indicators proportionally', () => {
    const result = scoreGroup(indicators({ a: values({ I5: null, I6: null }) }, ['I5', 'I6']));
    expect(result.dropped).toEqual(['I5', 'I6']);
    expect(result.effectiveWeights).toEqual({
      I1: (25 / 70) * 100,
      I2: (15 / 70) * 100,
      I3: (15 / 70) * 100,
      I4: (15 / 70) * 100,
    });
    const total = Object.values(result.effectiveWeights).reduce((s, w) => s + w, 0);
    expect(total).toBeCloseTo(100);
  });

  it('scores only from the Indicators that have data', () => {
    const member = values({ I1: 2, I2: 1, I3: 1, I4: 1, I5: null, I6: null });
    const result = scoreGroup(indicators({ a: member }, ['I5', 'I6']));
    expect(result.scores.get('a')).toBeCloseTo((2 * 25 + 15 + 15 + 15) / 70);
  });

  it('keeps a score with exactly 3 Indicators left', () => {
    const result = scoreGroup(indicators({ a: values() }, ['I4', 'I5', 'I6']));
    expect(result.insufficientData).toBe(false);
    expect(result.scores.get('a')).toBeCloseTo(1);
  });

  it('reports not enough data and no score when fewer than 3 Indicators are left', () => {
    const result = scoreGroup(indicators({ a: values(), b: values() }, ['I3', 'I4', 'I5', 'I6']));
    expect(result.insufficientData).toBe(true);
    expect(result.scores.get('a')).toBeNull();
    expect(result.scores.get('b')).toBeNull();
    expect(result.effectiveWeights).toEqual({});
  });

  it('reports not enough data when every Indicator left has weight 0', () => {
    const weights = { I1: 0, I2: 0, I3: 0, I4: 40, I5: 30, I6: 30 };
    const result = scoreGroup(indicators({ a: values() }, ['I4', 'I5', 'I6']), weights);
    expect(result.insufficientData).toBe(true);
    expect(result.scores.get('a')).toBeNull();
  });
});

describe('redistributeWeights', () => {
  it('returns the weights unchanged when nothing is dropped', () => {
    expect(redistributeWeights(DEFAULT_WEIGHTS, INDICATOR_CODES)).toEqual(DEFAULT_WEIGHTS);
  });
});
