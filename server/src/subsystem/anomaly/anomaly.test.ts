import { describe, expect, it } from 'vitest';
import {
  ANOMALY_SCORE_THRESHOLD,
  AnomalyDetectionController,
  type IIsolationForestBoundary,
} from './AnomalyDetectionController.js';
import { AnomalyDetectionSubsystem } from './AnomalyDetectionSubsystem.js';
import {
  InsufficientDataException,
  ModelFailedException,
  type IndicatorRow,
} from './IAnomalyDetector.js';
import { IsolationForestBoundary } from './IsolationForestBoundary.js';

const row = (memberId: string, value = 1): IndicatorRow => ({
  memberId,
  values: { I1: value, I2: value, I3: value, I4: value, I5: value, I6: value },
});
const rows = (count: number) => Array.from({ length: count }, (_, i) => row(`m${i}`));

class FakeBoundary implements IIsolationForestBoundary {
  calls = 0;
  constructor(private readonly result: () => number[]) {}
  score(): number[] {
    this.calls++;
    return this.result();
  }
}

const subsystemWith = (boundary: IIsolationForestBoundary) =>
  new AnomalyDetectionSubsystem(new AnomalyDetectionController(boundary));

describe('AnomalyDetectionSubsystem', () => {
  it('refuses fewer than 20 Students (BR-18)', () => {
    const boundary = new FakeBoundary(() => []);
    expect(() => subsystemWith(boundary).detect(rows(19))).toThrow(InsufficientDataException);
    expect(boundary.calls).toBe(0);
  });

  it('marks only scores above the threshold as anomalies', () => {
    const scores = Array.from({ length: 20 }, () => 0.4);
    scores[0] = ANOMALY_SCORE_THRESHOLD;
    scores[1] = 0.51;
    const result = subsystemWith(new FakeBoundary(() => scores)).detect(rows(20));

    expect(result).toHaveLength(20);
    expect(result[0]).toEqual({ memberId: 'm0', score: 0.5, anomaly: false });
    expect(result[1]).toEqual({ memberId: 'm1', score: 0.51, anomaly: true });
    expect(result.filter((r) => r.anomaly)).toHaveLength(1);
  });

  it('turns a library error into ModelFailedException', () => {
    const boundary = new FakeBoundary(() => {
      throw new Error('boom');
    });
    expect(() => subsystemWith(boundary).detect(rows(20))).toThrow(ModelFailedException);
  });

  it.each([
    ['too few scores', () => Array.from({ length: 19 }, () => 0.4)],
    ['a NaN score', () => [NaN, ...Array.from({ length: 19 }, () => 0.4)]],
  ])('rejects %s from the library', (_name, result) => {
    expect(() => subsystemWith(new FakeBoundary(result)).detect(rows(20))).toThrow(
      ModelFailedException,
    );
  });

  it.each([
    ['a NaN Indicator', { memberId: 'bad', values: { ...row('x').values, I3: NaN } }],
    ['a missing Indicator', { memberId: 'bad', values: { I1: 1, I2: 1, I3: 1, I4: 1, I5: 1 } }],
  ])('rejects a row with %s before calling the library', (_name, bad) => {
    const boundary = new FakeBoundary(() => Array.from({ length: 21 }, () => 0.4));
    expect(() => subsystemWith(boundary).detect([...rows(20), bad])).toThrow(ModelFailedException);
    expect(boundary.calls).toBe(0);
  });
});

describe('IsolationForestBoundary', () => {
  it('scores an extreme Student as the clearest anomaly', () => {
    const normal = Array.from({ length: 40 }, (_, i) => row(`m${i}`, 0.9 + (i % 5) * 0.05));
    const matrix = [...normal, row('outlier', 0.05)];

    const result = subsystemWith(new IsolationForestBoundary()).detect(matrix);
    const outlier = result.find((r) => r.memberId === 'outlier')!;

    expect(result).toHaveLength(41);
    expect(result.every((r) => r.score > 0 && r.score < 1)).toBe(true);
    expect(outlier.anomaly).toBe(true);
    expect(outlier.score).toBe(Math.max(...result.map((r) => r.score)));
  });
});
