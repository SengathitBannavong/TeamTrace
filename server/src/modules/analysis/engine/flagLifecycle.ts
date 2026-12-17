import type { FlagRule, GroupRuleResult, RuleFlag } from './flagRules.js';

export type FlagStatus = 'OPEN' | 'AWAITING_EXPLANATION' | 'CONFIRMED' | 'REJECTED' | 'AUTO_CLOSED';
export type ExistingFlag = {
  flagId: string;
  memberId: string;
  status: FlagStatus;
  rules: FlagRule[]; // rules that fired when the flag was raised/last updated
  decidedScore: number | null; // Contribution Score stored at CONFIRMED/REJECTED, else null
};
export type FlagAction =
  | { type: 'CREATE'; flag: RuleFlag }
  | { type: 'UPDATE'; flagId: string; flag: RuleFlag }
  | { type: 'AUTO_CLOSE'; flagId: string; memberId: string }
  | {
      type: 'NOTIFY_CHANGED';
      flagId: string;
      memberId: string;
      decidedScore: number;
      score: number;
    };

export const RERAISE_DROP = 0.2; // BR-21
const EPS = 1e-9;

const undecided = (s: FlagStatus) => s === 'OPEN' || s === 'AWAITING_EXPLANATION';
// BR-21: "same reason" = same rule set (order-insensitive).
const sameRules = (a: FlagRule[], b: FlagRule[]) =>
  a.length === b.length && a.every((r) => b.includes(r));

export function reconcileFlags(input: {
  result: GroupRuleResult;
  scores: Map<string, number | null>;
  existing: ExistingFlag[];
}): FlagAction[] {
  const { result, scores, existing } = input;
  if (result.status !== 'ELIGIBLE') return [];

  const actions: FlagAction[] = [];
  const flagged = new Set(result.flags.map((f) => f.memberId));

  for (const flag of result.flags) {
    const mine = existing.filter((e) => e.memberId === flag.memberId);
    const open = mine.find((e) => undecided(e.status));
    if (open) {
      actions.push({ type: 'UPDATE', flagId: open.flagId, flag });
      continue;
    }
    if (mine.some((e) => e.status === 'CONFIRMED')) continue;
    const blocked = mine.some(
      (e) =>
        e.status === 'REJECTED' &&
        sameRules(e.rules, flag.rules) &&
        (e.decidedScore === null || flag.score > e.decidedScore - RERAISE_DROP + EPS),
    );
    if (!blocked) actions.push({ type: 'CREATE', flag });
  }

  for (const e of existing) {
    if (undecided(e.status) && !flagged.has(e.memberId)) {
      actions.push({ type: 'AUTO_CLOSE', flagId: e.flagId, memberId: e.memberId });
    }
  }

  for (const e of existing) {
    const score = scores.get(e.memberId);
    if (e.status !== 'CONFIRMED' || e.decidedScore === null) continue;
    if (score == null || Math.abs(score - e.decidedScore) < RERAISE_DROP - EPS) continue;
    actions.push({
      type: 'NOTIFY_CHANGED',
      flagId: e.flagId,
      memberId: e.memberId,
      decidedScore: e.decidedScore,
      score,
    });
  }

  return actions;
}
