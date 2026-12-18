import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { AnomalyDetectionController } from './subsystem/anomaly/AnomalyDetectionController.js';
import { AnomalyDetectionSubsystem } from './subsystem/anomaly/AnomalyDetectionSubsystem.js';
import { IsolationForestBoundary } from './subsystem/anomaly/IsolationForestBoundary.js';
import { BEHAVIOURS, GROUP_KINDS } from './modules/seed/domain/Behaviour.js';
import {
  armConfusion,
  evaluateDataset,
  evaluationPlan,
  metrics,
  type Arm,
  type DatasetEvaluation,
  type Metrics,
} from './modules/seed/domain/flagEvaluation.js';
import { generateDataset } from './modules/seed/domain/generateDataset.js';
import { Random } from './modules/seed/domain/Random.js';

// Composition root for `npm run evaluate -w server` (T35, ADR 0002). Reads and writes no database.
const SPLITS = [
  { name: 'validation', seed: 20261 },
  { name: 'test', seed: 20262 },
] as const;
const PROJECTS_PER_SPLIT = 20;
// The npm isolation-forest package draws from Math.random, so the HYBRID arm is repeated.
const MODEL_REPEATS = 5;
const NOW = new Date('2026-12-08T05:00:00Z');
const ARMS: Arm[] = ['RULES_ONLY', 'HYBRID'];

const outDir = fileURLToPath(new URL('../../docs/qa/T35-evaluation/', import.meta.url));
const detector = new AnomalyDetectionSubsystem(
  new AnomalyDetectionController(new IsolationForestBoundary()),
);

const pct = (v: number | null) => (v === null ? '—' : `${(v * 100).toFixed(1)} %`);
const num = (v: number | null) => (v === null ? '—' : v.toFixed(2));
const row = (cells: (string | number)[]) => `| ${cells.join(' | ')} |`;
const table = (head: string[], rows: (string | number)[][]) =>
  [row(head), row(head.map(() => '---')), ...rows.map(row)].join('\n');
const metricCells = (m: Metrics) => [
  num(m.precision),
  num(m.recall),
  num(m.f1),
  pct(m.falseFlagRate),
];

function report(name: string, runs: DatasetEvaluation[]): string {
  const [first] = runs;
  const outcomes = first!.outcomes;
  const students = outcomes.length;
  const freeRiders = outcomes.filter((o) => o.freeRider).length;
  const hybridRuns = runs.map((r) => metrics(armConfusion(r.outcomes, 'HYBRID')));
  const spread = (pick: (m: Metrics) => number | null) => {
    const values = hybridRuns.map(pick).filter((v): v is number => v !== null);
    return `${num(Math.min(...values))}–${num(Math.max(...values))}`;
  };

  const byKind = GROUP_KINDS.map((kind) => {
    const inKind = outcomes.filter((o) => o.kind === kind);
    return [
      kind,
      inKind.length,
      inKind.filter((o) => o.freeRider).length,
      ...ARMS.flatMap((arm) => {
        const m = metrics(armConfusion(inKind, arm));
        return [num(m.recall), pct(m.falseFlagRate)];
      }),
    ];
  });

  const byBehaviour = BEHAVIOURS.map((behaviour) => {
    const of = outcomes.filter((o) => o.behaviour === behaviour);
    const rate = (arm: Arm) => pct(of.filter((o) => o.flagged[arm] !== null).length / of.length);
    const bySource = (source: string) => of.filter((o) => o.flagged.HYBRID === source).length;
    return [
      behaviour,
      of[0]?.freeRider ? 'yes' : 'no',
      of.length,
      rate('RULES_ONLY'),
      rate('HYBRID'),
      bySource('RULE'),
      bySource('MODEL'),
      bySource('RULE_AND_MODEL'),
    ];
  });

  const modes = [...new Set(first!.modes)].join(', ');
  return [
    `## ${name}`,
    '',
    `${PROJECTS_PER_SPLIT} Projects, ${students} Students, ${freeRiders} Free-riders (${pct(freeRiders / students)}). Analysis mode: ${modes}.`,
    '',
    '### Overall',
    '',
    table(
      ['Arm', 'Precision', 'Recall', 'F1', 'False-flag rate'],
      ARMS.map((arm) => [arm, ...metricCells(metrics(armConfusion(outcomes, arm)))]),
    ),
    '',
    `HYBRID over ${MODEL_REPEATS} runs of the model: precision ${spread((m) => m.precision)}, recall ${spread((m) => m.recall)}, false-flag rate ${spread((m) => m.falseFlagRate)}.`,
    '',
    '### Per Group kind',
    '',
    table(
      [
        'Group kind',
        'Students',
        'Free-riders',
        'Recall (rules)',
        'False flags (rules)',
        'Recall (hybrid)',
        'False flags (hybrid)',
      ],
      byKind,
    ),
    '',
    '### Per behaviour',
    '',
    table(
      [
        'Behaviour',
        'Free-rider',
        'Students',
        'Flagged (rules)',
        'Flagged (hybrid)',
        'Hybrid: RULE',
        'Hybrid: MODEL',
        'Hybrid: RULE_AND_MODEL',
      ],
      byBehaviour,
    ),
    '',
  ].join('\n');
}

function modelCsv(split: string, run: DatasetEvaluation): string[] {
  const outcomeOf = new Map(run.outcomes.map((o) => [o.memberId, o]));
  return run.modelRows.map((r) => {
    const o = outcomeOf.get(r.memberId)!;
    return [
      split,
      JSON.stringify(r.project),
      r.memberId,
      o.kind,
      o.behaviour,
      o.freeRider ? 1 : 0,
      o.contributionScore ?? '',
      ...['I1', 'I2', 'I3', 'I4', 'I5', 'I6'].map((c) => r.values[c] ?? ''),
      r.score.toFixed(6),
      r.anomaly ? 1 : 0,
    ].join(',');
  });
}

mkdirSync(outDir, { recursive: true });
const sections: string[] = [];
const csv = [
  'split,project,member,kind,behaviour,free_rider,contribution_score,I1,I2,I3,I4,I5,I6,npm_score,npm_anomaly',
];
for (const split of SPLITS) {
  const plan = evaluationPlan(new Random(split.seed), PROJECTS_PER_SPLIT, split.name);
  const data = generateDataset({ seed: split.seed, now: NOW, plan });
  const runs = Array.from({ length: MODEL_REPEATS }, () => evaluateDataset(data, NOW, detector));
  sections.push(report(split.name, runs));
  csv.push(...modelCsv(split.name, runs[0]!));
}

writeFileSync(
  `${outDir}results.md`,
  [
    '# T35 results (generated)',
    '',
    `<!-- Generated by \`npm run evaluate -w server\`; do not edit. Simulated "now": ${NOW.toISOString().slice(0, 10)}. -->`,
    '',
    ...sections,
  ].join('\n'),
);
writeFileSync(`${outDir}model-input.csv`, `${csv.join('\n')}\n`);
console.log(sections.join('\n'));
console.log(`Wrote ${outDir}results.md and model-input.csv`);
