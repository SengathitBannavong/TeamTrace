import { api } from './client';

export type PeerReviewRound = {
  id: string;
  projectId: string;
  openedAt: string;
  closesAt: string;
  closedAt: string | null;
};

export type PeerRating = {
  rateeMemberId: string;
  score: number;
  comment: string;
};

export type PeerReviewSubmission = {
  id: string;
  roundId: string;
  reviewerMemberId: string;
  status: 'DRAFT' | 'SUBMITTED';
  submittedAt: string | null;
  ratings: PeerRating[];
};

export type PeerReviewMember = {
  memberId: string;
  userId: string;
  name: string;
};

// BR-14: only closed rounds with at least 2 Submitted ratings of the Student.
export type MyPeerReviewResult = { roundId: string; closedAt: string; average: number };

export const peerReviewApi = {
  openRound: (projectId: string, closesAt: string) =>
    api<{ round: PeerReviewRound }>(`/projects/${projectId}/peer-review-rounds`, {
      method: 'POST',
      body: JSON.stringify({ closesAt }),
    }),
  listRounds: (projectId: string) =>
    api<{ items: PeerReviewRound[] }>(`/projects/${projectId}/peer-review-rounds`),
  extendRound: (roundId: string, closesAt: string) =>
    api<{ round: PeerReviewRound }>(`/peer-review-rounds/${roundId}`, {
      method: 'PATCH',
      body: JSON.stringify({ closesAt }),
    }),
  closeRound: (roundId: string) =>
    api<{ round: PeerReviewRound }>(`/peer-review-rounds/${roundId}/close`, {
      method: 'POST',
    }),
  getProgress: (roundId: string) =>
    api<{
      roundId: string;
      totalMembers: number;
      submittedMembers: number;
      groups: {
        groupId: string;
        name: string;
        totalMembers: number;
        missingMembers: { memberId: string; name: string; studentCode?: string | null }[];
      }[];
    }>(`/peer-review-rounds/${roundId}/progress`),
  listMyResults: (projectId: string) =>
    api<{ results: MyPeerReviewResult[] }>(`/projects/${projectId}/my-peer-review-results`),
  getMySubmission: (roundId: string) =>
    api<{
      round: PeerReviewRound;
      submission: PeerReviewSubmission | null;
      ratees: PeerReviewMember[];
    }>(`/peer-review-rounds/${roundId}/my-submission`),
  saveDraft: (roundId: string, ratings: PeerRating[]) =>
    api<{ submission: PeerReviewSubmission }>(`/peer-review-rounds/${roundId}/my-submission`, {
      method: 'PUT',
      body: JSON.stringify({ ratings }),
    }),
  submit: (roundId: string) =>
    api<{ submission: PeerReviewSubmission }>(
      `/peer-review-rounds/${roundId}/my-submission/submit`,
      { method: 'POST' },
    ),
};
