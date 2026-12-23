import type { FlagStatus } from '../engine/flagLifecycle.js';
import type { FlagSource } from '../engine/flags.js';

export type { FlagStatus };

export type FlagRecord = {
  id: string;
  memberId: string;
  userId: string; // the flagged Student
  studentName: string;
  studentCode?: string | null;
  groupId: string;
  groupName: string;
  projectId: string;
  status: FlagStatus;
  source: FlagSource;
  explanation: string;
  contributionScore: number | null;
  version: number;
  createdAt: Date;
};

export type FlagEventRecord = {
  fromStatus: FlagStatus | null;
  toStatus: FlagStatus;
  actorName: string | null; // null = system
  reason: string | null;
  contributionScore: number | null;
  occurredAt: Date;
};

export type ExplanationRecord = {
  id: string;
  content: string;
  evidenceLink: string | null;
  submittedAt: Date;
};

/** The member's score and Indicator values in the latest SUCCEEDED run. */
export type MemberIndicators = {
  score: number | null;
  values: { code: string; value: number }[];
};
