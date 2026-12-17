import {
  ModelFailedException,
  type AnomalyScore,
  type IndicatorMatrix,
} from './IAnomalyDetector.js';

// Isolation Forest scores lie in (0, 1). Above 0.5 is an anomaly, the same cut-off as
// scikit-learn's contamination='auto', so T35 can compare both libraries on equal terms (AS-06).
export const ANOMALY_SCORE_THRESHOLD = 0.5;

export interface IIsolationForestBoundary {
  score(rows: ReadonlyArray<Readonly<Record<string, number>>>): number[];
}

export class AnomalyDetectionController {
  constructor(private readonly boundary: IIsolationForestBoundary) {}

  detect(matrix: IndicatorMatrix): AnomalyScore[] {
    assertWellFormed(matrix);

    let scores: number[];
    try {
      scores = this.boundary.score(matrix.map((row) => row.values));
    } catch (error) {
      throw new ModelFailedException('Isolation Forest failed', { cause: error });
    }

    if (scores.length !== matrix.length || !scores.every(Number.isFinite)) {
      throw new ModelFailedException('Isolation Forest returned invalid scores');
    }
    return matrix.map((row, i) => ({
      memberId: row.memberId,
      score: scores[i],
      anomaly: scores[i] > ANOMALY_SCORE_THRESHOLD,
    }));
  }
}

// A NaN or a missing feature would silently corrupt the tree splits instead of failing.
function assertWellFormed(matrix: IndicatorMatrix): void {
  const keys = Object.keys(matrix[0]?.values ?? {})
    .sort()
    .join();
  for (const row of matrix) {
    const values = Object.values(row.values);
    if (Object.keys(row.values).sort().join() !== keys || !values.every(Number.isFinite)) {
      throw new ModelFailedException(`Invalid Indicator row for member ${row.memberId}`);
    }
  }
}
