import type { PeerRating, PeerReviewRound } from '@/api/peerReview';

export const COMMENT_MAX = 1000;

export type RatingDraft = { score: number | null; comment: string };
export type RatingDrafts = Record<string, RatingDraft>;

export function isRoundOpen(round: PeerReviewRound, now: Date = new Date()): boolean {
  return round.closedAt === null && new Date(round.closesAt).getTime() > now.getTime();
}

export function validateRating(draft: RatingDraft | undefined): string | null {
  if (!draft || draft.score === null) return 'Chọn điểm từ 1 đến 5.';
  if (!Number.isInteger(draft.score) || draft.score < 1 || draft.score > 5) {
    return 'Điểm phải từ 1 đến 5.';
  }
  const comment = draft.comment.trim();
  if (comment.length === 0) return 'Nhập nhận xét.';
  if (comment.length > COMMENT_MAX) return `Nhận xét tối đa ${COMMENT_MAX} ký tự.`;
  return null;
}

export function validateAll(rateeIds: string[], drafts: RatingDrafts): Record<string, string> {
  const errors: Record<string, string> = {};
  for (const id of rateeIds) {
    const error = validateRating(drafts[id]);
    if (error) errors[id] = error;
  }
  return errors;
}

// The server rejects a rating without a valid score and comment, so a draft keeps only complete ones.
export function completeRatings(rateeIds: string[], drafts: RatingDrafts): PeerRating[] {
  return rateeIds.flatMap((id) => {
    const draft = drafts[id];
    if (!draft || validateRating(draft) !== null) return [];
    return [{ rateeMemberId: id, score: draft.score as number, comment: draft.comment.trim() }];
  });
}

export function draftsFromRatings(ratings: PeerRating[]): RatingDrafts {
  return Object.fromEntries(
    ratings.map((r) => [r.rateeMemberId, { score: r.score, comment: r.comment }]),
  );
}

// Server requires an ISO instant; <input type="datetime-local"> gives local wall time.
export function localInputToIso(value: string, now: Date = new Date()): string | null {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime()) || date.getTime() <= now.getTime()) return null;
  return date.toISOString();
}

export function isoToLocalInput(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

// End of the day, `days` from now, as the value of a datetime-local input.
export function deadlineInDays(days: number, now: Date = new Date()): string {
  const end = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, 23, 59);
  return isoToLocalInput(end.toISOString());
}
