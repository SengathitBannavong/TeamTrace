import { describe, expect, it } from 'vitest';
import {
  InsufficientDataException,
  ModelFailedException,
  type AnomalyScore,
  type IAnomalyDetector,
  type IndicatorMatrix,
} from '../../../subsystem/anomaly/IAnomalyDetector.js';
import { mergeFlags, type DetectedAnomaly, type EligibleStudent } from './flags.js';
import { IsolationForestDetector } from './isolationForestDetector.js';
import type { IndicatorValues } from './types.js';

const fairShare: IndicatorValues = { I1: 1, I2: 1, I3: 1, I4: 1, I5: 1, I6: 1 };

const student = (
  memberId: string,
  score = 1,
  indicators: Partial<IndicatorValues> = {},
  groupId = `g-${memberId}`,
): EligibleStudent => ({ memberId, groupId, score, indicators: { ...fairShare, ...indicators } });

const cohort = (count: number, extra: EligibleStudent[] = []) => [
  ...Array.from({ length: count - extra.length }, (_, i) => student(`m${i}`)),
  ...extra,
];

class StubDetector implements IAnomalyDetector {
  received: IndicatorMatrix | null = null;
  constructor(
    private readonly anomalies: string[] = [],
    private readonly failure?: Error,
  ) {}
  detect(matrix: IndicatorMatrix): AnomalyScore[] {
    this.received = matrix;
    if (this.failure) throw this.failure;
    return matrix.map(({ memberId }) => {
      const anomaly = this.anomalies.includes(memberId);
      return { memberId, score: anomaly ? 0.7 : 0.4, anomaly };
    });
  }
}

const ruleFlag: DetectedAnomaly = {
  memberId: 'ruled',
  source: 'RULE',
  reasons: ['Contribution Score = 0.30 × Fair Share, dưới ngưỡng 0.5'],
};

describe('IsolationForestDetector', () => {
  it('runs the model on every eligible Student, dropped Indicators as 1.0 (BR-18)', () => {
    const stub = new StubDetector();
    const students = cohort(20, [student('dropped', 0.9, { I5: null, I6: 0.4 })]);

    const outcome = new IsolationForestDetector(stub).detect(students);

    expect(outcome.mode).toBe('HYBRID');
    expect(stub.received).toHaveLength(20);
    expect(stub.received!.find((r) => r.memberId === 'dropped')!.values).toEqual({
      I1: 1,
      I2: 1,
      I3: 1,
      I4: 1,
      I5: 1,
      I6: 0.4,
    });
    expect(outcome.modelAnomaly.size).toBe(20);
  });

  it('flags a low-side outlier with source MODEL', () => {
    const outcome = new IsolationForestDetector(new StubDetector(['low'])).detect(
      cohort(20, [student('low', 0.6)]),
    );

    expect(outcome.flags).toEqual([
      { memberId: 'low', source: 'MODEL', reasons: [expect.any(String)] },
    ]);
    expect(outcome.modelAnomaly.get('low')).toBe(true);
    expect(outcome.workConcentratedGroups).toEqual([]);
  });

  it('turns high-side outliers into a work concentration label, not a flag (BR-18)', () => {
    const outcome = new IsolationForestDetector(new StubDetector(['high', 'even', 'peer'])).detect(
      cohort(20, [
        student('high', 1.8, {}, 'g1'),
        student('even', 1.0, {}, 'g2'),
        student('peer', 1.4, {}, 'g1'),
      ]),
    );

    expect(outcome.flags).toEqual([]);
    expect(outcome.workConcentratedGroups).toEqual(['g1', 'g2']);
  });

  it('does not flag a low score the model finds normal', () => {
    const outcome = new IsolationForestDetector(new StubDetector()).detect(
      cohort(20, [student('low', 0.3)]),
    );
    expect(outcome.flags).toEqual([]);
  });

  it('explains a model flag with the two Indicators furthest from Fair Share', () => {
    const outcome = new IsolationForestDetector(new StubDetector(['low'])).detect(
      cohort(20, [student('low', 0.7, { I1: 0.8, I3: 0.1, I4: null, I5: 1.9, I6: 0.95 })]),
    );

    expect(outcome.flags[0].reasons).toEqual([
      'Mô hình phát hiện bất thường: I3 = 0.10 × Fair Share, I5 = 1.90 × Fair Share',
    ]);
  });

  describe('fallback to rules only (NFR-17)', () => {
    it('skips the model below 20 eligible Students', () => {
      const stub = new StubDetector(['m0']);
      const outcome = new IsolationForestDetector(stub).detect(cohort(19));

      expect(stub.received).toBeNull();
      expect(outcome).toEqual({
        mode: 'RULES_ONLY_FEW_STUDENTS',
        flags: [],
        workConcentratedGroups: [],
        modelAnomaly: new Map(),
      });
    });

    it.each([
      ['ModelFailedException', new ModelFailedException('bad'), 'RULES_ONLY_MODEL_FAILED'],
      ['an unexpected error', new TypeError('bug'), 'RULES_ONLY_MODEL_FAILED'],
      ['InsufficientDataException', new InsufficientDataException(19), 'RULES_ONLY_FEW_STUDENTS'],
    ])('catches %s', (_name, error, mode) => {
      const outcome = new IsolationForestDetector(new StubDetector([], error)).detect(cohort(20));
      expect(outcome.mode).toBe(mode);
      expect(outcome.flags).toEqual([]);
      expect(outcome.modelAnomaly.size).toBe(0);
    });

    it('treats a result missing a Student as a model failure', () => {
      const partial: IAnomalyDetector = {
        detect: (matrix) => matrix.slice(1).map((r) => ({ ...r, score: 0.9, anomaly: true })),
      };
      const outcome = new IsolationForestDetector(partial).detect(
        cohort(20, [student('low', 0.2)]),
      );
      expect(outcome.mode).toBe('RULES_ONLY_MODEL_FAILED');
      expect(outcome.flags).toEqual([]);
    });

    it('keeps every rule flag when the model fails', () => {
      const outcome = new IsolationForestDetector(
        new StubDetector([], new ModelFailedException('bad')),
      ).detect(cohort(20));
      expect(mergeFlags([ruleFlag], outcome.flags)).toEqual([ruleFlag]);
    });
  });
});

describe('mergeFlags', () => {
  const modelFlag = (memberId: string): DetectedAnomaly => ({
    memberId,
    source: 'MODEL',
    reasons: ['Mô hình phát hiện bất thường: I3 = 0.10 × Fair Share, I4 = 0.20 × Fair Share'],
  });

  it('records the source of each flag', () => {
    const merged = mergeFlags([ruleFlag], [modelFlag('modelled')]);
    expect(merged.map((f) => [f.memberId, f.source])).toEqual([
      ['ruled', 'RULE'],
      ['modelled', 'MODEL'],
    ]);
  });

  it('gives a Student caught by both one RULE_AND_MODEL flag with both explanations', () => {
    const merged = mergeFlags([ruleFlag], [modelFlag('ruled')]);
    expect(merged).toEqual([
      {
        memberId: 'ruled',
        source: 'RULE_AND_MODEL',
        reasons: [...ruleFlag.reasons, ...modelFlag('ruled').reasons],
      },
    ]);
  });

  it('never removes a rule flag (BR-18)', () => {
    expect(mergeFlags([ruleFlag], [])).toEqual([ruleFlag]);
  });
});
