import type { FlagRule, RuleFlag } from './flagRules.js';
import type { DetectedAnomaly, FlagSource } from './flags.js';

export type FlagStatus = 'OPEN' | 'AWAITING_EXPLANATION' | 'CONFIRMED' | 'REJECTED' | 'AUTO_CLOSED';
export type ExistingFlag = {
  flagId: string;
  memberId: string;
  status: FlagStatus;
  source: FlagSource;
  rules: FlagRule[]; // rules that fired when the flag was raised/last updated
  decidedScore: number | null; // Contribution Score stored at CONFIRMED/REJECTED, else null
};
export type FlagCandidate = {
  memberId: string;
  source: FlagSource;
  rules: FlagRule[];
  reasons: string[];
};
export type FlagAction =
  | { type: 'CREATE'; candidate: FlagCandidate; score: number }
  | { type: 'UPDATE'; flagId: string; candidate: FlagCandidate; score: number }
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
// BR-21: "same reason" = same source and same rule set (order-insensitive).
const sameReason = (e: ExistingFlag, c: FlagCandidate) =>
  e.source === c.source &&
  e.rules.length === c.rules.length &&
  e.rules.every((r) => c.rules.includes(r));

// Rule flags keep their rules through mergeFlags; model-only flags have none.
export function toCandidates(
  merged: readonly DetectedAnomaly[],
  ruleFlags: readonly RuleFlag[],
): FlagCandidate[] {
  return merged.map(({ memberId, source, reasons }) => ({
    memberId,
    source,
    reasons,
    rules: ruleFlags.find((f) => f.memberId === memberId)?.rules ?? [],
  }));
}

export function reconcileFlags(input: {
  eligible: boolean;
  candidates: readonly FlagCandidate[];
  scores: Map<string, number | null>;
  existing: ExistingFlag[];
}): FlagAction[] {
  const { eligible, candidates, scores, existing } = input;
  if (!eligible) return [];

  const actions: FlagAction[] = [];
  const flagged = new Set(candidates.map((c) => c.memberId));

  for (const candidate of candidates) {
    const score = scores.get(candidate.memberId);
    if (score == null) continue;
    const mine = existing.filter((e) => e.memberId === candidate.memberId);
    const open = mine.find((e) => undecided(e.status));
    if (open) {
      actions.push({ type: 'UPDATE', flagId: open.flagId, candidate, score });
      continue;
    }
    if (mine.some((e) => e.status === 'CONFIRMED')) continue;
    const blocked = mine.some(
      (e) =>
        e.status === 'REJECTED' &&
        sameReason(e, candidate) &&
        (e.decidedScore === null || score > e.decidedScore - RERAISE_DROP + EPS),
    );
    if (!blocked) actions.push({ type: 'CREATE', candidate, score });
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
