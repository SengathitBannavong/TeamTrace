import { describe, expect, it } from 'vitest';
import type { FlagRule, GroupFlagStatus, RuleFlag } from './flagRules.js';
import { reconcileFlags, type ExistingFlag, type FlagStatus } from './flagLifecycle.js';

const flag = (memberId: string, score: number, rules: FlagRule[] = ['LOW_SCORE']): RuleFlag => ({
  memberId,
  score,
  rules,
  explanation: 'x',
});

const ex = (flagId: string, status: FlagStatus, o: Partial<ExistingFlag> = {}): ExistingFlag => ({
  flagId,
  memberId: 'a',
  status,
  rules: ['LOW_SCORE'],
  decidedScore: null,
  ...o,
});

const run = (
  flags: RuleFlag[],
  existing: ExistingFlag[],
  o: { status?: GroupFlagStatus; scores?: [string, number | null][] } = {},
) =>
  reconcileFlags({
    result: { groupId: 'g1', status: o.status ?? 'ELIGIBLE', flags },
    scores: new Map(o.scores ?? flags.map((f) => [f.memberId, f.score] as [string, number])),
    existing,
  });

describe('flag lifecycle (BR-21, BR-22)', () => {
  it('CREATE for a new flag', () => {
    const f = flag('a', 0.4);
    expect(run([f], [])).toEqual([{ type: 'CREATE', flag: f }]);
  });

  it('UPDATE keeps OPEN and AWAITING_EXPLANATION flags', () => {
    const f = flag('a', 0.4);
    expect(run([f], [ex('f1', 'OPEN')])).toEqual([{ type: 'UPDATE', flagId: 'f1', flag: f }]);
    expect(run([f], [ex('f2', 'AWAITING_EXPLANATION')])).toEqual([
      { type: 'UPDATE', flagId: 'f2', flag: f },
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

  it.each<GroupFlagStatus>(['TOO_EARLY', 'INSUFFICIENT_DATA'])('%s returns nothing', (status) => {
    expect(run([flag('a', 0.4)], [ex('f1', 'OPEN', { memberId: 'b' })], { status })).toEqual([]);
  });

  it('CONFIRMED blocks CREATE', () => {
    expect(run([flag('a', 0.3)], [ex('f1', 'CONFIRMED', { decidedScore: 0.4 })])).toEqual([]);
  });

  it('REJECTED with same rules blocks at drop 0.19', () => {
    const rejected = ex('f1', 'REJECTED', { decidedScore: 0.6 });
    expect(run([flag('a', 0.41)], [rejected])).toEqual([]);
  });

  it('REJECTED with same rules re-raises at exactly 0.2 drop (epsilon)', () => {
    const f = flag('a', 0.4);
    expect(run([f], [ex('f1', 'REJECTED', { decidedScore: 0.6 })])).toEqual([
      { type: 'CREATE', flag: f },
    ]);
  });

  it('REJECTED with different rules does not block', () => {
    const f = flag('a', 0.59, ['LOW_SCORE', 'PEER_GAP']);
    expect(run([f], [ex('f1', 'REJECTED', { decidedScore: 0.6 })])).toEqual([
      { type: 'CREATE', flag: f },
    ]);
  });

  it('rule set comparison ignores order', () => {
    const rejected = ex('f1', 'REJECTED', { decidedScore: 0.6, rules: ['PEER_GAP', 'LOW_SCORE'] });
    expect(run([flag('a', 0.59, ['LOW_SCORE', 'PEER_GAP'])], [rejected])).toEqual([]);
  });

  it('REJECTED with null decidedScore blocks', () => {
    expect(run([flag('a', 0.1)], [ex('f1', 'REJECTED')])).toEqual([]);
  });

  it('all matching REJECTED flags must allow re-raise (lowest decidedScore)', () => {
    const rejected = [
      ex('f1', 'REJECTED', { decidedScore: 0.6 }),
      ex('f2', 'REJECTED', { decidedScore: 0.5 }),
    ];
    expect(run([flag('a', 0.4)], rejected)).toEqual([]);
    expect(run([flag('a', 0.3)], rejected)).toHaveLength(1);
  });

  it('NOTIFY_CHANGED at drop 0.2 but not 0.19, once per flag', () => {
    const confirmed = ex('f1', 'CONFIRMED', { decidedScore: 0.6 });
    const scores = (s: number): [string, number][] => [['a', s]];
    expect(run([flag('a', 0.4)], [confirmed], { scores: scores(0.4) })).toEqual([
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
    const f = flag('a', 0.4);
    expect(run([f], [ex('f1', 'AUTO_CLOSED', { decidedScore: 0.9 })])).toEqual([
      { type: 'CREATE', flag: f },
    ]);
    expect(run([], [ex('f1', 'AUTO_CLOSED')])).toEqual([]);
  });

  it('orders CREATE/UPDATE, then AUTO_CLOSE, then NOTIFY_CHANGED', () => {
    const out = run(
      [flag('a', 0.4)],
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
});
