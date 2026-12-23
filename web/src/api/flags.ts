import { api } from './client';
import type { FlagStatus } from './report';

// Contract: spec/07-api.md → M6 flags (built in #147).
export type FlagRecord = {
  id: string;
  memberId: string;
  userId: string;
  studentName: string;
  studentCode?: string | null;
  groupId: string;
  groupName: string;
  projectId: string;
  status: FlagStatus;
  source: 'RULE' | 'MODEL' | 'RULE_AND_MODEL';
  explanation: string;
  contributionScore: number | null;
  version: number;
  createdAt: string;
};

export type FlagEvent = {
  fromStatus: FlagStatus | null;
  toStatus: FlagStatus;
  actorName: string | null;
  reason: string | null;
  contributionScore: number | null;
  occurredAt: string;
};

export type StudentExplanation = {
  id: string;
  content: string;
  evidenceLink: string | null;
  submittedAt: string;
};

export type FlagDetail = {
  flag: FlagRecord;
  events: FlagEvent[];
  explanations: StudentExplanation[];
};

// ADR 0001: built from the Indicators, never from the model.
export type FlagIndicatorExplanation = {
  explanation: string;
  contributionScore: number | null;
  indicators: { code: string; value: number }[];
};

export type FlagDecision = 'confirm' | 'reject' | 'reopen' | 'request-explanation';

export const listProjectFlags = (projectId: string, status?: FlagStatus) =>
  api<{ flags: FlagRecord[] }>(`/projects/${projectId}/flags${status ? `?status=${status}` : ''}`);

export const getFlag = (flagId: string) => api<FlagDetail>(`/flags/${flagId}`);

export const getFlagExplanation = (flagId: string) =>
  api<FlagIndicatorExplanation>(`/flags/${flagId}/explanation`);

// request-explanation sends the message as `content`; the other decisions send `reason`.
export const decideFlag = (flagId: string, decision: FlagDecision, text: string, version: number) =>
  api<{ flag: FlagRecord }>(`/flags/${flagId}/${decision}`, {
    method: 'POST',
    body: JSON.stringify(
      decision === 'request-explanation' ? { content: text, version } : { reason: text, version },
    ),
  });

export const listMyFlags = () => api<{ flags: FlagRecord[] }>('/me/flags');

export const submitExplanation = (flagId: string, content: string, evidenceLink?: string) =>
  api<{ explanation: StudentExplanation }>(`/flags/${flagId}/explanations`, {
    method: 'POST',
    body: JSON.stringify(evidenceLink ? { content, evidenceLink } : { content }),
  });
