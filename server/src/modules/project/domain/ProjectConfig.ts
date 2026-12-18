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
  term: string;
  courseCode: string;
  classCode: string;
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

export type ProjectChange = AnalysisSettingsChange & {
  term?: string;
  courseCode?: string;
  classCode?: string;
  endDate?: Date;
};

const DAY_MS = 24 * 60 * 60 * 1000;
// BR-33: a grace period for flag decisions, explanations and Peer Review after the end date.
export const CLOSE_AFTER_DAYS = 30;

export const closingDate = (endDate: Date): Date =>
  new Date(endDate.getTime() + CLOSE_AFTER_DAYS * DAY_MS);

// The calendar day in Vietnam, as a UTC midnight like the DATE columns Prisma returns.
export const vietnamToday = (now: Date): Date =>
  new Date(`${now.toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' })}T00:00:00Z`);

// Projects whose end date is before this day are past the grace period: end_date < today - 30.
export const autoCloseCutoff = (now: Date): Date =>
  new Date(vietnamToday(now).getTime() - CLOSE_AFTER_DAYS * DAY_MS);

// FR46: active Projects first, then the archive; newest Term first within each.
export function sortForList(projects: ProjectDetail[]): ProjectDetail[] {
  const rank = (p: ProjectDetail) => (p.status === 'ACTIVE' ? 0 : 1);
  return [...projects].sort(
    (a, b) =>
      rank(a) - rank(b) ||
      b.term.localeCompare(a.term) ||
      b.startDate.getTime() - a.startDate.getTime() ||
      a.name.localeCompare(b.name),
  );
}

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
