import { formatScore } from './flagRules.js';
import {
  InsufficientDataException,
  MIN_STUDENTS_FOR_MODEL,
  type AnomalyScore,
  type IAnomalyDetector,
  type IndicatorRow,
} from '../../../subsystem/anomaly/IAnomalyDetector.js';
import {
  FAIR_SHARE,
  type AnalysisMode,
  type DetectedAnomaly,
  type EligibleStudent,
} from './flags.js';
import { INDICATOR_CODES, type IndicatorCode } from './types.js';

export type ModelOutcome = {
  mode: AnalysisMode;
  flags: DetectedAnomaly[];
  workConcentratedGroups: string[];
  // Empty when the model did not run, so member_score.model_anomaly stays NULL.
  modelAnomaly: Map<string, boolean>;
};

// US-32: the model explanation names the two Indicators furthest from Fair Share.
const DEVIATIONS_IN_EXPLANATION = 2;

export class IsolationForestDetector {
  constructor(private readonly detector: IAnomalyDetector) {}

  detect(students: readonly EligibleStudent[]): ModelOutcome {
    if (students.length < MIN_STUDENTS_FOR_MODEL) return rulesOnly('RULES_ONLY_FEW_STUDENTS');

    let scores: AnomalyScore[];
    try {
      scores = this.detector.detect(students.map(toRow));
    } catch (error) {
      // NFR-17: any model failure falls back to rules; the analysis itself never fails here.
      return rulesOnly(
        error instanceof InsufficientDataException
          ? 'RULES_ONLY_FEW_STUDENTS'
          : 'RULES_ONLY_MODEL_FAILED',
      );
    }

    const modelAnomaly = new Map(scores.map((s) => [s.memberId, s.anomaly]));
    if (students.some((s) => !modelAnomaly.has(s.memberId))) {
      return rulesOnly('RULES_ONLY_MODEL_FAILED');
    }

    const outliers = students.filter((s) => modelAnomaly.get(s.memberId));
    // BR-18: only the below-Fair-Share side becomes a flag; the high side labels the Group.
    const flags = outliers
      .filter((s) => s.score < FAIR_SHARE)
      .map((s) => ({ memberId: s.memberId, source: 'MODEL' as const, reasons: [explain(s)] }));
    const workConcentratedGroups = [
      ...new Set(outliers.filter((s) => s.score >= FAIR_SHARE).map((s) => s.groupId)),
    ];

    return { mode: 'HYBRID', flags, workConcentratedGroups, modelAnomaly };
  }
}

function rulesOnly(mode: AnalysisMode): ModelOutcome {
  return { mode, flags: [], workConcentratedGroups: [], modelAnomaly: new Map() };
}

// BR-18: Indicators dropped for the whole Group (BR-16) enter the model as Fair Share.
function toRow(student: EligibleStudent): IndicatorRow {
  const values = Object.fromEntries(
    INDICATOR_CODES.map((code) => [code, student.indicators[code] ?? FAIR_SHARE]),
  );
  return { memberId: student.memberId, values };
}

function explain(student: EligibleStudent): string {
  const deviations = INDICATOR_CODES.flatMap((code) => {
    const value = student.indicators[code];
    return value === null ? [] : [{ code, value }];
  })
    .sort((a, b) => Math.abs(b.value - FAIR_SHARE) - Math.abs(a.value - FAIR_SHARE))
    .slice(0, DEVIATIONS_IN_EXPLANATION);
  return `Mô hình thấy bất thường ở ${deviations.map(formatDeviation).join(', ')}`;
}

function formatDeviation({ code, value }: { code: IndicatorCode; value: number }): string {
  return `${code} (${formatScore(value)})`;
}
