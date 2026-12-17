import { describe, expect, it } from 'vitest';
import type { FlagRule } from './flagRules.js';
import { mergeFlags, type FlagSource } from './flags.js';
import {
  reconcileFlags,
  toCandidates,
  type ExistingFlag,
  type FlagCandidate,
  type FlagStatus,
} from './flagLifecycle.js';

const cand = (
  memberId: string,
  rules: FlagRule[] = ['LOW_SCORE'],
  source: FlagSource = 'RULE',
): FlagCandidate => ({ memberId, source, rules, reasons: ['x'] });

const ex = (flagId: string, status: FlagStatus, o: Partial<ExistingFlag> = {}): ExistingFlag => ({
  flagId,
  memberId: 'a',
  status,
  source: 'RULE',
  rules: ['LOW_SCORE'],
  decidedScore: null,
  ...o,
});

// Candidate scores default to `score`; pass `scores` to override.
const run = (
  candidates: FlagCandidate[],
  existing: ExistingFlag[],
  o: { eligible?: boolean; score?: number; scores?: [string, number | null][] } = {},
) =>
  reconcileFlags({
    eligible: o.eligible ?? true,
    candidates,
    scores: new Map(
      o.scores ?? candidates.map((c) => [c.memberId, o.score ?? 0.4] as [string, number]),
    ),
    existing,
  });

describe('flag lifecycle (BR-21, BR-22)', () => {
  it('CREATE for a new flag', () => {
    const f = cand('a');
    expect(run([f], [])).toEqual([{ type: 'CREATE', candidate: f, score: 0.4 }]);
  });

  it('UPDATE keeps OPEN and AWAITING_EXPLANATION flags', () => {
    const f = cand('a');
    expect(run([f], [ex('f1', 'OPEN')])).toEqual([
      { type: 'UPDATE', flagId: 'f1', candidate: f, score: 0.4 },
    ]);
    expect(run([f], [ex('f2', 'AWAITING_EXPLANATION')])).toEqual([
      { type: 'UPDATE', flagId: 'f2', candidate: f, score: 0.4 },
    ]);
  });

  it('AUTO_CLOSE when the condition is no longer met', () => {
    expect(
      run([], [ex('f1', 'OPEN'), ex('f2', 'AWAITING_EXPLANATION', { memberId: 'b' })]),
    ).toEqual([
      { type: 'AUTO_CLOSE', flagId: 'f1', memberId: 'a' },
      { type: 'AUTO_CLOSE', flagId: 'f2', memberId: 'b' },
    ]);
  });

  it('not eligible (TOO_EARLY / INSUFFICIENT_DATA) returns nothing', () => {
    expect(run([cand('a')], [ex('f1', 'OPEN', { memberId: 'b' })], { eligible: false })).toEqual(
      [],
    );
  });

  it('CONFIRMED blocks CREATE', () => {
    expect(
      run([cand('a')], [ex('f1', 'CONFIRMED', { decidedScore: 0.4 })], { score: 0.3 }),
    ).toEqual([]);
  });

  it('REJECTED with same rules blocks at drop 0.19', () => {
    const rejected = ex('f1', 'REJECTED', { decidedScore: 0.6 });
    expect(run([cand('a')], [rejected], { score: 0.41 })).toEqual([]);
  });

  it('REJECTED with same rules re-raises at exactly 0.2 drop (epsilon)', () => {
    const f = cand('a');
    expect(run([f], [ex('f1', 'REJECTED', { decidedScore: 0.6 })])).toEqual([
      { type: 'CREATE', candidate: f, score: 0.4 },
    ]);
  });

  it('REJECTED with different rules does not block', () => {
    const f = cand('a', ['LOW_SCORE', 'PEER_GAP']);
    expect(run([f], [ex('f1', 'REJECTED', { decidedScore: 0.6 })], { score: 0.59 })).toEqual([
      { type: 'CREATE', candidate: f, score: 0.59 },
    ]);
  });

  it('rule set comparison ignores order', () => {
    const rejected = ex('f1', 'REJECTED', { decidedScore: 0.6, rules: ['PEER_GAP', 'LOW_SCORE'] });
    expect(run([cand('a', ['LOW_SCORE', 'PEER_GAP'])], [rejected], { score: 0.59 })).toEqual([]);
  });

  it('REJECTED with null decidedScore blocks', () => {
    expect(run([cand('a')], [ex('f1', 'REJECTED')], { score: 0.1 })).toEqual([]);
  });

  it('all matching REJECTED flags must allow re-raise (lowest decidedScore)', () => {
    const rejected = [
      ex('f1', 'REJECTED', { decidedScore: 0.6 }),
      ex('f2', 'REJECTED', { decidedScore: 0.5 }),
    ];
    expect(run([cand('a')], rejected)).toEqual([]);
    expect(run([cand('a')], rejected, { score: 0.3 })).toHaveLength(1);
  });

  it('NOTIFY_CHANGED at drop 0.2 but not 0.19, once per flag', () => {
    const confirmed = ex('f1', 'CONFIRMED', { decidedScore: 0.6 });
    const scores = (s: number): [string, number][] => [['a', s]];
    expect(run([cand('a')], [confirmed], { scores: scores(0.4) })).toEqual([
      { type: 'NOTIFY_CHANGED', flagId: 'f1', memberId: 'a', decidedScore: 0.6, score: 0.4 },
    ]);
    expect(run([], [confirmed], { scores: scores(0.41) })).toEqual([]);
    expect(run([], [confirmed], { scores: scores(0.8) })).toHaveLength(1);
  });

  it('NOTIFY_CHANGED skips null score', () => {
    const confirmed = ex('f1', 'CONFIRMED', { decidedScore: 0.6 });
    expect(run([], [confirmed], { scores: [['a', null]] })).toEqual([]);
  });

  it('AUTO_CLOSED flags are ignored', () => {
    const f = cand('a');
    expect(run([f], [ex('f1', 'AUTO_CLOSED', { decidedScore: 0.9 })])).toEqual([
      { type: 'CREATE', candidate: f, score: 0.4 },
    ]);
    expect(run([], [ex('f1', 'AUTO_CLOSED')])).toEqual([]);
  });

  it('orders CREATE/UPDATE, then AUTO_CLOSE, then NOTIFY_CHANGED', () => {
    const out = run(
      [cand('a')],
      [
        ex('c', 'CONFIRMED', { memberId: 'c', decidedScore: 0.9 }),
        ex('b', 'OPEN', { memberId: 'b' }),
      ],
      {
        scores: [
          ['a', 0.4],
          ['c', 0.5],
        ],
      },
    );
    expect(out.map((a) => a.type)).toEqual(['CREATE', 'AUTO_CLOSE', 'NOTIFY_CHANGED']);
  });

  it('a different source with the same rules is a new reason, not blocked', () => {
    const rejected = ex('f1', 'REJECTED', { decidedScore: 0.6 });
    const c = cand('a', ['LOW_SCORE'], 'RULE_AND_MODEL');
    expect(run([c], [rejected], { score: 0.59 })).toEqual([
      { type: 'CREATE', candidate: c, score: 0.59 },
    ]);
  });

  it('a model-only candidate (no rules) is created and blocked like any other', () => {
    const c = cand('a', [], 'MODEL');
    expect(run([c], [])).toEqual([{ type: 'CREATE', candidate: c, score: 0.4 }]);
    const rejected = ex('f1', 'REJECTED', { source: 'MODEL', rules: [], decidedScore: 0.5 });
    expect(run([c], [rejected])).toEqual([]);
  });

  it('skips a candidate whose score is null', () => {
    expect(run([cand('a')], [], { scores: [['a', null]] })).toEqual([]);
  });
});

describe('toCandidates', () => {
  it('keeps rules for rule flags and gives model-only flags none', () => {
    const rule = {
      memberId: 'a',
      source: 'RULE' as const,
      score: 0.4,
      rules: ['LOW_SCORE' as const],
      reasons: ['r'],
    };
    const model = { memberId: 'b', source: 'MODEL' as const, reasons: ['m'] };
    const merged = mergeFlags([rule], [{ ...model, memberId: 'a' }, model]);
    expect(toCandidates(merged, [rule])).toEqual([
      { memberId: 'a', source: 'RULE_AND_MODEL', rules: ['LOW_SCORE'], reasons: ['r', 'm'] },
      { memberId: 'b', source: 'MODEL', rules: [], reasons: ['m'] },
    ]);
  });
});
