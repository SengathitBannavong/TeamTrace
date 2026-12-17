import type { IAnomalyDetector } from '../../../subsystem/anomaly/IAnomalyDetector.js';
import { scoreGroup, type GroupScores, type IndicatorWeights } from './contributionScore.js';
import { computeIndicators } from './indicators.js';
import { evaluateRules, type FlagRuleConfig } from './flagRules.js';
import {
  toCandidates,
  reconcileFlags,
  type ExistingFlag,
  type FlagAction,
} from './flagLifecycle.js';
import { mergeFlags, type AnalysisMode, type EligibleStudent } from './flags.js';
import { IsolationForestDetector } from './isolationForestDetector.js';
import {
  exemptCarriers,
  groupLabel,
  isWorkConcentrated,
  workCarriers,
  type GroupLabel,
} from './groupLabels.js';
import type { GroupActivity, GroupIndicators } from './types.js';

export type AnalysisInput = {
  now: Date;
  projectStart: Date;
  config: FlagRuleConfig;
  weights: IndicatorWeights;
  groups: GroupActivity[];
  existingFlags: ExistingFlag[];
};
export type GroupAnalysis = {
  groupId: string;
  label: GroupLabel | null;
  indicators: GroupIndicators;
  scores: GroupScores;
  actions: FlagAction[];
};
export type AnalysisOutput = {
  mode: AnalysisMode;
  groups: GroupAnalysis[];
  modelAnomaly: Map<string, boolean>;
};

// Pure: no DB, HTTP or events. The caller supplies activity and applies the actions.
export function runAnalysis(input: AnalysisInput, detector: IAnomalyDetector): AnalysisOutput {
  const { now, projectStart, config, weights } = input;

  const stage1 = input.groups.map((group) => {
    const indicators = computeIndicators(group);
    const scores = scoreGroup(indicators, weights);
    const rules = evaluateRules({
      indicators,
      scores,
      doneTasks: group.sources.doneTasks,
      projectStart,
      now,
      config,
    });
    return { indicators, scores, rules };
  });

  const students: EligibleStudent[] = stage1.flatMap(({ indicators, scores, rules }) =>
    rules.status !== 'ELIGIBLE'
      ? []
      : [...scores.scores].flatMap(([memberId, score]) =>
          score === null || !indicators.members.has(memberId)
            ? []
            : [
                {
                  memberId,
                  groupId: indicators.groupId,
                  score,
                  indicators: indicators.members.get(memberId)!,
                },
              ],
        ),
  );
  const model = new IsolationForestDetector(detector).detect(students);

  const groups = stage1.map(({ indicators, scores, rules }): GroupAnalysis => {
    const members = new Set(indicators.members.keys());
    const merged = mergeFlags(
      rules.flags,
      model.flags.filter((f) => members.has(f.memberId)),
    );
    const exempted = exemptCarriers(merged, new Set(workCarriers(indicators)));
    const actions = reconcileFlags({
      eligible: rules.status === 'ELIGIBLE',
      candidates: toCandidates(exempted, rules.flags),
      scores: scores.scores,
      existing: input.existingFlags.filter((e) => members.has(e.memberId)),
    });
    const label = groupLabel({
      insufficientData: scores.insufficientData,
      tooEarly: rules.status === 'TOO_EARLY',
      workConcentrated: isWorkConcentrated(indicators, new Set(model.workConcentratedGroups)),
    });
    return { groupId: indicators.groupId, label, indicators, scores, actions };
  });

  return { mode: model.mode, groups, modelAnomaly: model.modelAnomaly };
}
