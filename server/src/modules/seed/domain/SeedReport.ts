import { scoreGroup } from '../../analysis/engine/contributionScore.js';
import { computeIndicators } from '../../analysis/engine/indicators.js';
import type { IndicatorValues } from '../../analysis/engine/types.js';
import { DESCRIPTION, IS_FREE_RIDER, type Behaviour, type GroupKind } from './Behaviour.js';
import type { Dataset } from './Dataset.js';
import { toGroupActivity } from './toGroupActivity.js';

// BR-18 and BR-19 defaults; the seed uses the Project defaults.
export const MODEL_MIN_STUDENTS = 20;
export const MIN_TASK_DONE = 5;

export type LabelManifest = {
  seed: number;
  generatedAt: string;
  note: string;
  projects: {
    name: string;
    joinCode: string;
    students: number;
    expectedMode: 'HYBRID' | 'RULES_ONLY_FEW_STUDENTS';
    groups: {
      name: string;
      kind: GroupKind;
      members: {
        email: string;
        name: string;
        groupLeader: boolean;
        behaviour: Behaviour;
        description: string;
        freeRider: boolean;
      }[];
    }[];
  }[];
};

export type MemberPreview = {
  project: string;
  group: string;
  kind: GroupKind;
  email: string;
  behaviour: Behaviour;
  freeRider: boolean;
  doneTasks: number;
  indicators: IndicatorValues;
  contributionScore: number | null;
};

export function buildManifest(data: Dataset, seed: number, now: Date): LabelManifest {
  const userOf = new Map(data.users.map((u) => [u.id, u]));
  return {
    seed,
    generatedAt: now.toISOString(),
    note:
      'Ground-truth labels for evaluating Contribution Flags (ADR 0002). Not stored in the ' +
      'database: an Instructor reviewing flags in the demo must not see them.',
    projects: data.projects.map((p) => {
      const groups = data.groups.filter((g) => g.projectId === p.id);
      const students =
        data.members.filter((m) => groups.some((g) => g.id === m.groupId)).length +
        data.ungrouped.filter((s) => s.projectId === p.id).length;
      return {
        name: p.name,
        joinCode: p.joinCode,
        students,
        expectedMode: students >= MODEL_MIN_STUDENTS ? 'HYBRID' : 'RULES_ONLY_FEW_STUDENTS',
        groups: groups.map((g) => ({
          name: g.name,
          kind: g.kind,
          members: data.members
            .filter((m) => m.groupId === g.id)
            .map((m) => ({
              email: userOf.get(m.userId)!.email,
              name: userOf.get(m.userId)!.name,
              groupLeader: m.isLeader,
              behaviour: m.behaviour,
              description: DESCRIPTION[m.behaviour],
              freeRider: IS_FREE_RIDER[m.behaviour],
            })),
        })),
      };
    }),
  };
}

// Runs the analysis engine on the generated events. Nothing here is stored: Indicators are written
// only by the analysis run (UC16) reading these events from the database.
export function previewAnalysis(data: Dataset, now: Date): MemberPreview[] {
  const userOf = new Map(data.users.map((u) => [u.id, u]));
  const projectOf = new Map(data.projects.map((p) => [p.id, p]));

  return data.groups.flatMap((g) => {
    const activity = toGroupActivity(data, g.id, projectOf.get(g.projectId)!.closedAt ?? now);
    const indicators = computeIndicators(activity);
    const scores = scoreGroup(indicators);
    return data.members
      .filter((m) => m.groupId === g.id)
      .map((m) => ({
        project: projectOf.get(g.projectId)!.name,
        group: g.name,
        kind: g.kind,
        email: userOf.get(m.userId)!.email,
        behaviour: m.behaviour,
        freeRider: IS_FREE_RIDER[m.behaviour],
        doneTasks: activity.sources.doneTasks,
        indicators: indicators.members.get(m.id)!,
        contributionScore: scores.scores.get(m.id) ?? null,
      }));
  });
}
