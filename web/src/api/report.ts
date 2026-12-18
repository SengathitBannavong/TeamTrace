import { api } from './client';
import { withMissingApiMock } from './missingApi';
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

export type MemberFlag = {
  id: string;
  status: FlagStatus;
  source: string;
  explanation: string;
  createdAt: string;
  decision: {
    status: FlagStatus;
    actorName: string | null;
    reason: string | null;
    occurredAt: string;
  } | null;
};

export type ReceivedPeerReview = {
  roundId: string;
  roundClosedAt: string;
  reviewerMemberId: string;
  reviewerName: string;
  score: number;
  comment: string;
};

export type SourceTask = {
  id: string;
  title: string;
  complexityPoints: number;
  deadline: string;
  status: 'TODO' | 'IN_PROGRESS' | 'IN_REVIEW' | 'DONE';
  doneAt: string | null;
};
// NFR-13: Git items carry a day, never a time.
export type SourceCommit = { sha: string; day: string; linesChanged: number; url: string };
export type SourceReview = { prNumber: number; day: string; url: string };

export type MemberReport = {
  student: {
    memberId: string;
    userId: string;
    name: string;
    email: string;
    groupId: string;
    groupName: string;
    projectId: string;
    isLeader: boolean;
    status: 'ACTIVE' | 'LEFT';
    joinedAt: string;
    leftAt: string | null;
  };
  analysisRun: AnalysisRunSummary | null;
  notice: string;
  flagThresholdK: number;
  groupLabel: GroupLabel | null;
  excludedIndicators: IndicatorKey[];
  contributionScore: number | null;
  indicators: Partial<Record<IndicatorKey, number>>;
  flags: MemberFlag[];
  // null when the viewer is the Student (NFR-11).
  peerReviews: ReceivedPeerReview[] | null;
  sources: { tasks: SourceTask[]; commits: SourceCommit[]; reviews: SourceReview[] };
};

export type AnalysisRun = {
  status: RunStatus;
  mode: string;
  startedAt: string;
  finishedAt: string | null;
  newFlags: number;
};

// MISS-API: using mock this time: report endpoints are built in #148.
export const getProjectReport = (projectId: string) =>
  withMissingApiMock(() => api<ProjectReport>(`/projects/${projectId}/report`), mockProjectReport);

// MISS-API: using mock this time
export const getGroupReport = (groupId: string) =>
  withMissingApiMock(
    () => api<GroupReport>(`/groups/${groupId}/report`),
    () => mockGroupReport(groupId),
  );

// MISS-API: using mock this time
export const getGroupActivity = (groupId: string, from?: string, to?: string) => {
  const q = new URLSearchParams();
  if (from) q.set('from', from);
  if (to) q.set('to', to);
  const qs = q.size ? `?${q}` : '';
  return withMissingApiMock(
    () => api<GroupActivity>(`/groups/${groupId}/activity${qs}`),
    mockGroupActivity,
  );
};

export const getMemberReport = (groupId: string, memberId: string) =>
  api<MemberReport>(`/groups/${groupId}/members/${memberId}/report`);

export const runAnalysis = (projectId: string) =>
  api<{ analysisRunId: string; status: RunStatus }>(`/projects/${projectId}/analysis-runs`, {
    method: 'POST',
  });

export const getRun = (runId: string) => api<AnalysisRun>(`/analysis-runs/${runId}`);
