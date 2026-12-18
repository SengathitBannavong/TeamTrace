import type { MemberGitActivity } from '../../git/service/GitDataQuery.js';
import type { ReceivedPeerReview } from '../../peerreview/service/PeerReviewQuery.js';
import type { MemberProfile } from '../../project/service/GroupService.js';
import type { MemberTask } from '../../task/service/TaskQuery.js';
import type { FlagStatus } from '../engine/flagLifecycle.js';
import type { AnalysisMode, FlagSource } from '../engine/flags.js';
import type { GroupLabel } from '../engine/groupLabels.js';
import type { IndicatorCode } from '../engine/types.js';

export type RunSummary = { id: string; finishedAt: Date; mode: AnalysisMode };

/** The member's row in the latest SUCCEEDED run of the Project. */
export type MemberResult = {
  run: RunSummary;
  groupLabel: GroupLabel | null;
  excludedIndicators: IndicatorCode[];
  contributionScore: number | null;
  indicators: Partial<Record<IndicatorCode, number>>;
};

export type MemberFlag = {
  id: string;
  status: FlagStatus;
  source: FlagSource;
  explanation: string;
  createdAt: Date;
  decision: {
    status: FlagStatus;
    actorName: string | null;
    reason: string | null;
    occurredAt: Date;
  } | null;
};

export type MemberReport = {
  student: MemberProfile;
  analysisRun: RunSummary | null;
  notice: string;
  flagThresholdK: number;
  groupLabel: GroupLabel | null;
  excludedIndicators: IndicatorCode[];
  contributionScore: number | null;
  indicators: Partial<Record<IndicatorCode, number>>;
  flags: MemberFlag[];
  // null when the viewer is the Student: a rated person never sees who rated them (NFR-11).
  peerReviews: ReceivedPeerReview[] | null;
  sources: { tasks: MemberTask[] } & MemberGitActivity;
};
