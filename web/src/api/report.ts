import { api } from './client';
import { withMissingApiMock, type Sourced } from './missingApi';

export const INDICATOR_CODES = ['I1', 'I2', 'I3', 'I4', 'I5', 'I6'] as const;
export type IndicatorCode = (typeof INDICATOR_CODES)[number];
export type IndicatorValues = Partial<Record<IndicatorCode, number | null>>;
export type GroupLabel = 'INSUFFICIENT_DATA' | 'TOO_EARLY' | 'WORK_CONCENTRATED' | null;
export type FlagStatus = 'OPEN' | 'AWAITING_EXPLANATION' | 'CONFIRMED' | 'REJECTED';

export type AnalysisRunSummary = {
  id: string;
  finishedAt: string;
  mode: 'HYBRID' | 'RULES_ONLY_FEW_STUDENTS' | 'RULES_ONLY_MODEL_FAILED';
};

export type ReportFlag = {
  id: string;
  status: FlagStatus;
  source: 'RULE' | 'MODEL' | 'RULE_AND_MODEL';
};

export type ReportMember = {
  memberId: string;
  name: string;
  contributionScore: number | null;
  indicators: IndicatorValues;
  flag: ReportFlag | null;
};

export type ReportGroup = {
  groupId: string;
  name: string;
  label: GroupLabel;
  excludedIndicators: IndicatorCode[];
  excludedIndicatorReasons?: Partial<Record<IndicatorCode, string>>;
  missingData?: string[];
  members: ReportMember[];
};

export type ProjectReport = {
  projectName?: string;
  analysisRun: AnalysisRunSummary | null;
  notice?: string;
  missingData?: string[];
  groups: ReportGroup[];
};

export type GroupReport = ReportGroup & {
  projectId: string;
  projectName?: string;
  analysisRun?: AnalysisRunSummary | null;
  flagThresholdK?: number;
};

export type GroupActivityDay = {
  date: string;
  commits: number;
  tasksDone: number;
  reviews: number;
};

export type GroupActivity = {
  days: GroupActivityDay[];
};

export type AnalysisRun = {
  status: 'RUNNING' | 'SUCCEEDED' | 'FAILED';
  finishedAt?: string;
};

export function getProjectReport(projectId: string): Promise<Sourced<ProjectReport>> {
  const path = `/projects/${projectId}/report`;
  if (!import.meta.env.DEV) {
    return api<ProjectReport>(path).then((data) => ({ data, isMock: false }));
  }
  return withMissingApiMock(
    () => api<ProjectReport>(path),
    async () => (await import('./report.mock')).mockProjectReport(),
  );
}

export function getGroupReport(groupId: string): Promise<Sourced<GroupReport>> {
  const path = `/groups/${groupId}/report`;
  if (!import.meta.env.DEV) {
    return api<GroupReport>(path).then((data) => ({ data, isMock: false }));
  }
  return withMissingApiMock(
    () => api<GroupReport>(path),
    async () => (await import('./report.mock')).mockGroupReport(groupId),
  );
}

export function getGroupActivity(groupId: string): Promise<Sourced<GroupActivity>> {
  const path = `/groups/${groupId}/activity`;
  if (!import.meta.env.DEV) {
    return api<GroupActivity>(path).then((data) => ({ data, isMock: false }));
  }
  return withMissingApiMock(
    () => api<GroupActivity>(path),
    async () => (await import('./report.mock')).mockGroupActivity(),
  );
}

export const runAnalysis = (projectId: string) =>
  api<{ analysisRunId: string; status: 'RUNNING' }>(`/projects/${projectId}/analysis-runs`, {
    method: 'POST',
  });

export const getAnalysisRun = (runId: string) => api<AnalysisRun>(`/analysis-runs/${runId}`);
