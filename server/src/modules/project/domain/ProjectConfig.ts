export const INDICATOR_CODES = ['I1', 'I2', 'I3', 'I4', 'I5', 'I6'] as const;
export type IndicatorCode = (typeof INDICATOR_CODES)[number];
export type IndicatorWeights = Record<IndicatorCode, number>;

// BR-20
export const DEFAULT_WEIGHTS: IndicatorWeights = { I1: 25, I2: 15, I3: 15, I4: 15, I5: 10, I6: 20 };

// Same defaults as the project table in db/ddl.sql; BR-17 for k, BR-19 for the warm-up.
export const DEFAULT_SETTINGS = {
  minGroupSize: 3,
  maxGroupSize: 5,
  flagThresholdK: 0.5,
  warmUpWeeks: 2,
  weights: DEFAULT_WEIGHTS,
};

export type ProjectStatus = 'ACTIVE' | 'CLOSED';

export type ProjectSettings = {
  name: string;
  startDate: Date;
  endDate: Date;
  minGroupSize: number;
  maxGroupSize: number;
  flagThresholdK: number;
  warmUpWeeks: number;
  weights: IndicatorWeights;
};

export type NewProject = ProjectSettings & { joinCode: string; instructorId: string };

export type ProjectDetail = ProjectSettings & {
  id: string;
  joinCode: string;
  status: ProjectStatus;
  groupingLocked: boolean;
};

export type AnalysisSettingsChange = {
  weights?: IndicatorWeights;
  flagThresholdK?: number;
};

// spec/05-design.md → IProjectTeamService.getConfig: what the next analysis run reads.
export type ProjectConfig = {
  weights: IndicatorWeights;
  flagThresholdK: number;
  warmUpWeeks: number;
  minTaskDone: number;
};

export class JoinCodeTakenError extends Error {
  constructor(readonly joinCode: string) {
    super(`Join Code ${joinCode} is already in use`);
  }
}
