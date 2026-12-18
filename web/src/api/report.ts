import { api, ApiError } from './client';
import { mockGroupActivity, mockGroupReport, mockProjectReport } from './report.mock';

export type IndicatorKey = 'I1' | 'I2' | 'I3' | 'I4' | 'I5' | 'I6';
export type GroupLabel = 'INSUFFICIENT_DATA' | 'TOO_EARLY' | 'WORK_CONCENTRATED';
export type FlagStatus = 'OPEN' | 'AWAITING_EXPLANATION' | 'CONFIRMED' | 'REJECTED' | 'AUTO_CLOSED';
export type RunStatus = 'RUNNING' | 'SUCCEEDED' | 'FAILED';

export type ReportFlag = { id: string; status: FlagStatus; source: string };

export type ReportMember = {
  memberId: string;
  name: string;
  contributionScore: number | null;
  indicators: Partial<Record<IndicatorKey, number>>;
  flag: ReportFlag | null;
};

export type ReportGroup = {
  groupId: string;
  name: string;
  label: GroupLabel | null;
  excludedIndicators: IndicatorKey[];
  members: ReportMember[];
};

export type AnalysisRunSummary = { id: string; finishedAt: string; mode: string };

export type ProjectReport = {
  analysisRun: AnalysisRunSummary | null;
  notice: string;
  // Reason the report is empty when analysisRun is null (#148).
  missingData?: string[];
  flagThresholdK?: number;
  groups: ReportGroup[];
};

export type GroupReport = ReportGroup & {
  analysisRun: AnalysisRunSummary | null;
  notice: string;
  missingData?: string[];
  flagThresholdK?: number;
  projectId?: string;
  projectName?: string;
};

export type ActivityDay = { date: string; commits: number; tasksDone: number; reviews: number };
export type GroupActivity = { days: ActivityDay[] };

export type AnalysisRun = {
  status: RunStatus;
  mode: string;
  startedAt: string;
  finishedAt: string | null;
  newFlags: number;
};

export type Sourced<T> = { data: T; isMock: boolean };

// #148 (report endpoints) is not merged yet: in dev a missing route falls back to mock data;
// a real 404 (not your Project) still shows the error.
// Remove this function and the report.mock.ts import once #148 lands.
async function withDevMock<T>(real: () => Promise<T>, mock: () => T): Promise<Sourced<T>> {
  try {
    return { data: await real(), isMock: false };
  } catch (err) {
    if (
      import.meta.env.DEV &&
      err instanceof ApiError &&
      err.status === 404 &&
      /route not found/i.test(err.message)
    ) {
      return { data: mock(), isMock: true };
    }
    throw err;
  }
}

export const getProjectReport = (projectId: string) =>
  withDevMock(() => api<ProjectReport>(`/projects/${projectId}/report`), mockProjectReport);

export const getGroupReport = (groupId: string) =>
  withDevMock(
    () => api<GroupReport>(`/groups/${groupId}/report`),
    () => mockGroupReport(groupId),
  );

export const getGroupActivity = (groupId: string, from?: string, to?: string) => {
  const q = new URLSearchParams();
  if (from) q.set('from', from);
  if (to) q.set('to', to);
  const qs = q.size ? `?${q}` : '';
  return withDevMock(
    () => api<GroupActivity>(`/groups/${groupId}/activity${qs}`),
    mockGroupActivity,
  );
};

export const runAnalysis = (projectId: string) =>
  api<{ analysisRunId: string; status: RunStatus }>(`/projects/${projectId}/analysis-runs`, {
    method: 'POST',
  });

export const getRun = (runId: string) => api<AnalysisRun>(`/analysis-runs/${runId}`);
