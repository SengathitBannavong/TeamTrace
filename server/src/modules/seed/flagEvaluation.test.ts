import { describe, expect, it } from 'vitest';
import type { IAnomalyDetector } from '../../subsystem/anomaly/IAnomalyDetector.js';
import { GROUP_KINDS } from './domain/Behaviour.js';
import {
  armConfusion,
  confusion,
  evaluateDataset,
  evaluationPlan,
  metrics,
} from './domain/flagEvaluation.js';
import { generateDataset } from './domain/generateDataset.js';
import { Random } from './domain/Random.js';

const NOW = new Date('2026-12-08T05:00:00Z');

describe('evaluationPlan', () => {
  const plan = evaluationPlan(new Random(1), 3, 'p');

  it('puts every Group kind and at least 20 Students in each Project', () => {
    for (const project of plan) {
      expect(new Set(project.groups.map((g) => g.kind))).toEqual(new Set(GROUP_KINDS));
      expect(project.groups.flatMap((g) => g.members).length).toBeGreaterThanOrEqual(20);
    }
  });

  it('gives each non-code Group a documentation role and is the same for the same seed', () => {
    for (const g of plan.flatMap((p) => p.groups).filter((g) => g.kind === 'NON_CODE_ROLE')) {
      expect(g.members[0]).toBe('DOC_ROLE');
    }
    expect(evaluationPlan(new Random(1), 3, 'p')).toEqual(plan);
  });
});

describe('metrics', () => {
  it('computes precision, recall, F1 and false-flag rate from the confusion matrix', () => {
    const c = confusion([
      { freeRider: true, flagged: true },
      { freeRider: true, flagged: false },
      { freeRider: false, flagged: true },
      { freeRider: false, flagged: false },
      { freeRider: false, flagged: false },
    ]);
    expect(c).toEqual({ tp: 1, fp: 1, fn: 1, tn: 2 });
    const m = metrics(c);
    expect(m.precision).toBe(0.5);
    expect(m.recall).toBe(0.5);
    expect(m.f1).toBe(0.5);
    expect(m.falseFlagRate).toBeCloseTo(1 / 3);
  });

  it('has no value where nothing was flagged or nobody is a Free-rider', () => {
    expect(metrics({ tp: 0, fp: 0, fn: 0, tn: 3 })).toEqual({
      precision: null,
      recall: null,
      f1: null,
      falseFlagRate: 0,
    });
  });
});

describe('evaluateDataset', () => {
  const plan = evaluationPlan(new Random(7), 1, 'eval');
  const data = generateDataset({ seed: 7, now: NOW, plan });
  const silentModel: IAnomalyDetector = {
    detect: (matrix) => matrix.map((r) => ({ memberId: r.memberId, score: 0.4, anomaly: false })),
  };
  const result = evaluateDataset(data, NOW, silentModel);

  it('reports every member once with the ground-truth label', () => {
    expect(result.outcomes).toHaveLength(data.members.length);
    expect(result.outcomes.filter((o) => o.freeRider).map((o) => o.behaviour)).not.toContain(
      'DOC_ROLE',
    );
  });

  it('runs the model in HYBRID mode and records what it saw', () => {
    expect(result.modes).toEqual(['HYBRID']);
    expect(result.modelRows.length).toBeGreaterThanOrEqual(20);
    expect(result.modelRows[0]!.values).toHaveProperty('I1');
  });

  it('gives the same flags to both arms when the model finds nothing', () => {
    expect(armConfusion(result.outcomes, 'HYBRID')).toEqual(
      armConfusion(result.outcomes, 'RULES_ONLY'),
    );
    expect(result.outcomes.every((o) => o.flagged.RULES_ONLY !== 'MODEL')).toBe(true);
  });
});
