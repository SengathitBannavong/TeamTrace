import type { IndicatorValues } from './types.js';

export type FlagSource = 'RULE' | 'MODEL' | 'RULE_AND_MODEL';
export type AnalysisMode = 'HYBRID' | 'RULES_ONLY_FEW_STUDENTS' | 'RULES_ONLY_MODEL_FAILED';

export const FAIR_SHARE = 1.0;

// A Student in a Group eligible for flags (BR-19) whose Group has a Contribution Score (BR-16).
export type EligibleStudent = {
  memberId: string;
  groupId: string;
  score: number;
  indicators: IndicatorValues;
};

// ADR 0001: reasons are built from Indicator values, never from model output.
export type DetectedAnomaly = {
  memberId: string;
  source: FlagSource;
  reasons: string[];
};

// BR-18: model flags never remove rule flags; a Student caught by both gets one flag.
export function mergeFlags(
  ruleFlags: readonly DetectedAnomaly[],
  modelFlags: readonly DetectedAnomaly[],
): DetectedAnomaly[] {
  const merged = new Map<string, DetectedAnomaly>(
    ruleFlags.map((flag) => [flag.memberId, { ...flag, source: 'RULE' }]),
  );
  for (const flag of modelFlags) {
    const rule = merged.get(flag.memberId);
    merged.set(
      flag.memberId,
      rule
        ? {
            memberId: flag.memberId,
            source: 'RULE_AND_MODEL',
            reasons: [...rule.reasons, ...flag.reasons],
          }
        : { ...flag, source: 'MODEL' },
    );
  }
  return [...merged.values()];
}
