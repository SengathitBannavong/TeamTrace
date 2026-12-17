// One row per Student; every row has the same feature keys (Indicator codes).
export type IndicatorRow = { memberId: string; values: Readonly<Record<string, number>> };
export type IndicatorMatrix = readonly IndicatorRow[];
export type AnomalyScore = { memberId: string; score: number; anomaly: boolean };

// BR-18
export const MIN_STUDENTS_FOR_MODEL = 20;

export interface IAnomalyDetector {
  detect(matrix: IndicatorMatrix): AnomalyScore[];
}

export class InsufficientDataException extends Error {
  constructor(count: number) {
    super(`The model needs at least ${MIN_STUDENTS_FOR_MODEL} eligible Students, got ${count}`);
    this.name = 'InsufficientDataException';
  }
}

export class ModelFailedException extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'ModelFailedException';
  }
}
