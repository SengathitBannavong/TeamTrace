import type { GroupScores } from './contributionScore.js';
import type { FlagSource } from './flags.js';
import type { GroupIndicators, IndicatorCode } from './types.js';

export type FlagRule = 'LOW_SCORE' | 'LOW_INDICATORS' | 'PEER_GAP';
export type FlagRuleConfig = { k: number; warmUpWeeks: number; minTaskDone: number };
// BR-17, BR-19
export const DEFAULT_FLAG_RULE_CONFIG: FlagRuleConfig = { k: 0.5, warmUpWeeks: 2, minTaskDone: 5 };
export type GroupFlagStatus = 'ELIGIBLE' | 'TOO_EARLY' | 'INSUFFICIENT_DATA';
export type RuleFlag = {
  memberId: string;
  source: Extract<FlagSource, 'RULE'>;
  score: number;
  rules: FlagRule[];
  reasons: string[];
};
export type GroupRuleResult = { groupId: string; status: GroupFlagStatus; flags: RuleFlag[] };

export const PEER_GAP_MIN = 0.5;
const WORK_INDICATORS: IndicatorCode[] = ['I1', 'I2', 'I3', 'I4'];
const MIN_LOW_INDICATORS = 3;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

// Scores are stored with 3 decimals; rounding the same way keeps the text equal to the screens.
export const formatScore = (n: number) => Number(n.toFixed(3)).toFixed(2);

export function evaluateRules(input: {
  indicators: GroupIndicators;
  scores: GroupScores;
  doneTasks: number;
  projectStart: Date;
  now: Date;
  config?: FlagRuleConfig;
}): GroupRuleResult {
  const { indicators, scores, doneTasks, projectStart, now } = input;
  const { k, warmUpWeeks, minTaskDone } = input.config ?? DEFAULT_FLAG_RULE_CONFIG;
  const groupId = indicators.groupId;

  if (scores.insufficientData) return { groupId, status: 'INSUFFICIENT_DATA', flags: [] };
  if (now.getTime() < projectStart.getTime() + warmUpWeeks * WEEK_MS || doneTasks < minTaskDone) {
    return { groupId, status: 'TOO_EARLY', flags: [] };
  }

  const flags: RuleFlag[] = [];
  for (const [memberId, score] of scores.scores) {
    const values = indicators.members.get(memberId);
    if (score === null || score >= 1 || !values) continue;

    const rules: FlagRule[] = [];
    const reasons: string[] = [];

    if (score < k) {
      rules.push('LOW_SCORE');
      reasons.push(`Contribution Score ${formatScore(score)}, dưới ngưỡng ${k}`);
    }

    const present = WORK_INDICATORS.filter((c) => values[c] !== null);
    const low = present.filter((c) => (values[c] as number) < k);
    if (low.length >= MIN_LOW_INDICATORS) {
      rules.push('LOW_INDICATORS');
      reasons.push(`${low.join(', ')} dưới ${k}`);
    }

    const i6 = values.I6;
    if (i6 !== null && present.length > 0) {
      const mean = present.reduce((s, c) => s + (values[c] as number), 0) / present.length;
      const gap = Math.abs(i6 - mean);
      if (gap >= PEER_GAP_MIN) {
        rules.push('PEER_GAP');
        reasons.push(
          `Peer Review (I6 ${formatScore(i6)}) ${i6 > mean ? 'cao' : 'thấp'} hơn nhiều so với trung bình I1–I4 (${formatScore(mean)})`,
        );
      }
    }

    if (rules.length > 0) flags.push({ memberId, source: 'RULE', score, rules, reasons });
  }

  return { groupId, status: 'ELIGIBLE', flags };
}
