import type { GroupReport, IndicatorKey } from '@/api/report';
import { INDICATORS } from './report';

// FR34, BR-29: a Group Leader manages work from the objective Indicators only.
export const OBJECTIVE_INDICATORS = INDICATORS.filter(({ key }) => key !== 'I6');

export type LeaderMemberRow = {
  memberId: string;
  name: string;
  isLeader: boolean;
  indicators: { key: IndicatorKey; label: string; value: number | null }[];
};

// The server already strips score, flag and I6 of the others; the page shows I1–I5 for everyone
// so a Leader's own private values never sit next to the others' in the comparison.
export function leaderRows(report: Pick<GroupReport, 'members' | 'excludedIndicators'>) {
  return report.members.map((m): LeaderMemberRow => ({
    memberId: m.memberId,
    name: m.name,
    isLeader: m.isLeader,
    indicators: OBJECTIVE_INDICATORS.map(({ key, label }) => ({
      key,
      label,
      value: report.excludedIndicators.includes(key) ? null : (m.indicators[key] ?? null),
    })),
  }));
}
