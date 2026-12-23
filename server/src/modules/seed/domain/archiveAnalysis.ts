import { runAnalysis, type AnalysisOutput } from '../../analysis/engine/analysisEngine.js';
import { DEFAULT_WEIGHTS } from '../../analysis/engine/contributionScore.js';
import { DEFAULT_FLAG_RULE_CONFIG } from '../../analysis/engine/flagRules.js';
import { IS_FREE_RIDER } from './Behaviour.js';
import type { Dataset } from './Dataset.js';
import { rulesOnly } from './flagEvaluation.js';
import { toGroupActivity } from './toGroupActivity.js';

export type ProjectArchive = {
  projectId: string;
  instructorId: string;
  closedAt: Date;
  output: AnalysisOutput;
  /** Members whose flag the Instructor confirmed; every other flag was rejected. */
  freeRiderIds: Set<string>;
};

export interface IProjectArchiver {
  /** Stores the last analysis of a finished Project, decides its flags and closes it. */
  archive(archive: ProjectArchive): Promise<void>;
}

// A closed Project takes no analysis (BR-27), so its last one is computed here by the same engine.
export function analyseArchives(data: Dataset): ProjectArchive[] {
  return data.projects.flatMap(({ id, startDate, closedAt, instructorId }) => {
    if (!closedAt) return [];
    const groups = data.groups.filter((g) => g.projectId === id);
    const groupIds = new Set(groups.map((g) => g.id));
    return [
      {
        projectId: id,
        instructorId,
        closedAt,
        output: runAnalysis(
          {
            now: closedAt,
            projectStart: startDate,
            config: DEFAULT_FLAG_RULE_CONFIG,
            weights: DEFAULT_WEIGHTS,
            groups: groups.map((g) => toGroupActivity(data, g.id, closedAt)),
            existingFlags: [],
          },
          rulesOnly,
        ),
        freeRiderIds: new Set(
          data.members
            .filter((m) => groupIds.has(m.groupId) && IS_FREE_RIDER[m.behaviour])
            .map((m) => m.id),
        ),
      },
    ];
  });
}
