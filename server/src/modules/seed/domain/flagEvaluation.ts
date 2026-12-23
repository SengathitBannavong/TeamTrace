import { runAnalysis } from '../../analysis/engine/analysisEngine.js';
import { DEFAULT_WEIGHTS } from '../../analysis/engine/contributionScore.js';
import { DEFAULT_FLAG_RULE_CONFIG } from '../../analysis/engine/flagRules.js';
import type { AnalysisMode, FlagSource } from '../../analysis/engine/flags.js';
import {
  InsufficientDataException,
  type AnomalyScore,
  type IAnomalyDetector,
  type IndicatorMatrix,
} from '../../../subsystem/anomaly/IAnomalyDetector.js';
import {
  GROUP_KINDS,
  IS_FREE_RIDER,
  type Behaviour,
  type GroupKind,
  type GroupPlan,
  type ProjectPlan,
} from './Behaviour.js';
import type { Dataset } from './Dataset.js';
import type { Random } from './Random.js';
import { toGroupActivity } from './toGroupActivity.js';

// ADR 0002 evaluation (T35): many simulated Projects, each with every Group kind, ≥ 20 Students
// so the model runs, and about half of the Groups holding one Free-rider.
const FREE_RIDERS: Behaviour[] = ['INACTIVE', 'TINY_COMMITS', 'LAST_MINUTE_RUSH'];
const GROUPS_PER_PROJECT = 6;

function groupPlan(rng: Random, kind: GroupKind, index: number): GroupPlan {
  const size = rng.int(4, 5);
  const members: Behaviour[] = Array.from({ length: size }, (_, i) =>
    kind === 'FRONTEND_BACKEND_SPLIT' ? (i % 2 === 0 ? 'FRONTEND' : 'BACKEND') : 'NORMAL',
  );
  if (kind === 'NON_CODE_ROLE') members[0] = 'DOC_ROLE';
  const firstWorker = kind === 'NON_CODE_ROLE' ? 1 : 0;
  if (rng.chance(0.2)) members[firstWorker] = 'CARRIES_GROUP';
  if (rng.chance(0.5)) members[size - 1] = rng.pick(FREE_RIDERS);
  return { name: `Group ${index + 1}`, kind, topic: '', description: '', members };
}

export function evaluationPlan(rng: Random, projects: number, label: string): ProjectPlan[] {
  return Array.from({ length: projects }, (_, p) => ({
    name: `${label} ${p + 1}`,
    weeksElapsed: 10,
    weeksLeft: 4,
    groups: Array.from({ length: GROUPS_PER_PROJECT }, (_, g) =>
      groupPlan(rng, g < GROUP_KINDS.length ? GROUP_KINDS[g]! : rng.pick(GROUP_KINDS), g),
    ),
  }));
}

export type Arm = 'RULES_ONLY' | 'HYBRID';

export type MemberOutcome = {
  project: string;
  kind: GroupKind;
  memberId: string;
  behaviour: Behaviour;
  freeRider: boolean;
  contributionScore: number | null;
  flagged: Record<Arm, FlagSource | null>;
};

/** What the model saw and answered for one eligible Student, for the scikit-learn comparison. */
export type ModelRow = {
  project: string;
  memberId: string;
  values: Readonly<Record<string, number>>;
  score: number;
  anomaly: boolean;
};

export type DatasetEvaluation = {
  outcomes: MemberOutcome[];
  modelRows: ModelRow[];
  modes: AnalysisMode[];
};

export const rulesOnly: IAnomalyDetector = {
  detect(matrix) {
    throw new InsufficientDataException(matrix.length);
  },
};

// Runs the same pure engine as UC16 on each simulated Project, once with the model and once without.
export function evaluateDataset(
  data: Dataset,
  now: Date,
  detector: IAnomalyDetector,
): DatasetEvaluation {
  const result: DatasetEvaluation = { outcomes: [], modelRows: [], modes: [] };

  for (const project of data.projects) {
    const groups = data.groups.filter((g) => g.projectId === project.id);
    const input = {
      now,
      projectStart: project.startDate,
      config: DEFAULT_FLAG_RULE_CONFIG,
      weights: DEFAULT_WEIGHTS,
      groups: groups.map((g) => toGroupActivity(data, g.id, now)),
      existingFlags: [],
    };

    const seen: { matrix: IndicatorMatrix; scores: AnomalyScore[] }[] = [];
    const recording: IAnomalyDetector = {
      detect(matrix) {
        const scores = detector.detect(matrix);
        seen.push({ matrix, scores });
        return scores;
      },
    };

    const runs = {
      HYBRID: runAnalysis(input, recording),
      RULES_ONLY: runAnalysis(input, rulesOnly),
    };
    result.modes.push(runs.HYBRID.mode);
    const flagsOf = (arm: Arm) => {
      const flagged = new Map<string, FlagSource>();
      for (const action of runs[arm].groups.flatMap((g) => g.actions)) {
        if (action.type === 'CREATE')
          flagged.set(action.candidate.memberId, action.candidate.source);
      }
      return flagged;
    };
    const flags = { HYBRID: flagsOf('HYBRID'), RULES_ONLY: flagsOf('RULES_ONLY') };
    const scores = new Map(runs.HYBRID.groups.flatMap((g) => [...g.scores.scores]));

    for (const group of groups) {
      for (const member of data.members.filter((m) => m.groupId === group.id)) {
        result.outcomes.push({
          project: project.name,
          kind: group.kind,
          memberId: member.id,
          behaviour: member.behaviour,
          freeRider: IS_FREE_RIDER[member.behaviour],
          contributionScore: scores.get(member.id) ?? null,
          flagged: {
            HYBRID: flags.HYBRID.get(member.id) ?? null,
            RULES_ONLY: flags.RULES_ONLY.get(member.id) ?? null,
          },
        });
      }
    }

    for (const recorded of seen) {
      const scoreOf = new Map(recorded.scores.map((s) => [s.memberId, s]));
      for (const row of recorded.matrix) {
        const s = scoreOf.get(row.memberId);
        if (!s) continue;
        result.modelRows.push({
          project: project.name,
          memberId: row.memberId,
          values: row.values,
          score: s.score,
          anomaly: s.anomaly,
        });
      }
    }
  }
  return result;
}

export type Confusion = { tp: number; fp: number; fn: number; tn: number };

export function confusion(items: readonly { freeRider: boolean; flagged: boolean }[]): Confusion {
  const c: Confusion = { tp: 0, fp: 0, fn: 0, tn: 0 };
  for (const { freeRider, flagged } of items) {
    if (freeRider) c[flagged ? 'tp' : 'fn'] += 1;
    else c[flagged ? 'fp' : 'tn'] += 1;
  }
  return c;
}

export type Metrics = {
  precision: number | null;
  recall: number | null;
  f1: number | null;
  falseFlagRate: number | null;
};

const ratio = (a: number, b: number) => (b === 0 ? null : a / b);

export function metrics(c: Confusion): Metrics {
  const precision = ratio(c.tp, c.tp + c.fp);
  const recall = ratio(c.tp, c.tp + c.fn);
  const f1 =
    precision === null || recall === null || precision + recall === 0
      ? null
      : (2 * precision * recall) / (precision + recall);
  return { precision, recall, f1, falseFlagRate: ratio(c.fp, c.fp + c.tn) };
}

export const armConfusion = (outcomes: readonly MemberOutcome[], arm: Arm) =>
  confusion(outcomes.map((o) => ({ freeRider: o.freeRider, flagged: o.flagged[arm] !== null })));
