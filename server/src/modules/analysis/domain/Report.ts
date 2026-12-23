import type { FlagStatus } from '../engine/flagLifecycle.js';
import type { FlagSource } from '../engine/flags.js';
import type { GroupLabel } from '../engine/groupLabels.js';
import type { IndicatorCode } from '../engine/types.js';
import type { RunSummary } from './MemberReport.js';

export type ReportFlag = { id: string; status: FlagStatus; source: FlagSource };

/** Stored results of the latest SUCCEEDED run of a Project. */
export type ProjectResults = {
  run: RunSummary;
  groups: Map<string, { label: GroupLabel | null; excludedIndicators: IndicatorCode[] }>;
  members: Map<
    string,
    { contributionScore: number | null; indicators: Partial<Record<IndicatorCode, number>> }
  >;
};

export type ReportMember = {
  memberId: string;
  name: string;
  /** A Group Leader does not receive the code of the others. */
  studentCode?: string | null;
  isLeader: boolean;
  contributionScore: number | null;
  indicators: Partial<Record<IndicatorCode, number>>;
  flag: ReportFlag | null;
};

export type ReportGroup = {
  groupId: string;
  name: string;
  label: GroupLabel | null;
  excludedIndicators: IndicatorCode[];
  members: ReportMember[];
};

type ReportHeader = {
  analysisRun: RunSummary | null;
  notice: string;
  // Why the report has no Indicators yet; empty once a run has succeeded.
  missingData: string[];
  flagThresholdK: number;
};

export type ProjectReport = ReportHeader & { groups: ReportGroup[] };

export type GroupReport = ReportHeader &
  ReportGroup & {
    projectId: string;
    projectName: string;
  };

// NFR-13: activity is counted per day, never per hour.
export type ActivityDay = { date: string; commits: number; tasksDone: number; reviews: number };
export type GroupActivity = { from: string; to: string; days: ActivityDay[] };

/** Where a Student finds their own report (US-36) and, as Leader, their Group's (US-37). */
export type MyReport = {
  projectId: string;
  projectName: string;
  groupId: string;
  groupName: string;
  memberId: string;
  isLeader: boolean;
};
