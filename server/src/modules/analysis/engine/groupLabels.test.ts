import { describe, expect, it } from 'vitest';
import { exemptCarriers, groupLabel, isWorkConcentrated, workCarriers } from './groupLabels.js';
import type { GroupIndicators, IndicatorValues } from './types.js';

const values = (I1: number | null): IndicatorValues => ({
  I1,
  I2: 1,
  I3: 1,
  I4: 1,
  I5: 1,
  I6: 1,
});

const group = (i1: Record<string, number | null>, groupId = 'g1'): GroupIndicators => ({
  groupId,
  available: ['I1', 'I2', 'I3', 'I4', 'I5', 'I6'],
  dropped: [],
  members: new Map(Object.entries(i1).map(([id, v]) => [id, values(v)])),
});

describe('work concentration (BR-31)', () => {
  it('labels a Group where one member holds at least twice the Fair Share of I1', () => {
    const g = group({ carrier: 2.0, a: 0.7, b: 0.7, c: 0.6 });
    expect(workCarriers(g)).toEqual(['carrier']);
    expect(isWorkConcentrated(g)).toBe(true);
  });

  it('does not label a Group just below the threshold', () => {
    const g = group({ top: 1.99, a: 0.67, b: 0.67, c: 0.67 });
    expect(workCarriers(g)).toEqual([]);
    expect(isWorkConcentrated(g)).toBe(false);
  });

  it('ignores I1 when the whole Group has no Task data', () => {
    expect(isWorkConcentrated(group({ a: null, b: null }))).toBe(false);
  });

  it('labels a Group where the model found a high-side outlier (BR-18)', () => {
    const g = group({ a: 1.5, b: 0.5 }, 'g7');
    expect(isWorkConcentrated(g, new Set(['g7']))).toBe(true);
    expect(isWorkConcentrated(g, new Set(['other']))).toBe(false);
  });

  it('never flags the member carrying the Group', () => {
    const flags = [
      { memberId: 'carrier', reasons: ['I3 = 0.20 × Fair Share'] },
      { memberId: 'idle', reasons: ['Contribution Score = 0.30 × Fair Share'] },
    ];
    expect(exemptCarriers(flags, new Set(['carrier']))).toEqual([flags[1]]);
  });
});

describe('groupLabel', () => {
  const none = { insufficientData: false, tooEarly: false, workConcentrated: false };

  it.each([
    [{ ...none }, null],
    [{ ...none, workConcentrated: true }, 'WORK_CONCENTRATED'],
    [{ ...none, tooEarly: true, workConcentrated: true }, 'TOO_EARLY'],
    [{ insufficientData: true, tooEarly: true, workConcentrated: true }, 'INSUFFICIENT_DATA'],
  ])('%o → %s', (state, label) => {
    expect(groupLabel(state)).toBe(label);
  });
});
