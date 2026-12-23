import type { IndicatorKey, MemberReport } from '@/api/report';
import { FAIR_SHARE } from './indicator';
import { INDICATORS } from './report';

export type IndicatorRow =
  | { key: IndicatorKey; label: string; kind: 'value'; value: number }
  | { key: IndicatorKey; label: string; kind: 'excluded' | 'pending' };

// Before the first analysis every Indicator is pending; afterwards a missing one was excluded for the Group.
export function indicatorRows(
  report: Pick<MemberReport, 'analysisRun' | 'excludedIndicators' | 'indicators'>,
): IndicatorRow[] {
  return INDICATORS.map(({ key, label }) => {
    const value = report.indicators[key];
    if (value !== undefined && !report.excludedIndicators.includes(key)) {
      return { key, label, kind: 'value', value };
    }
    return { key, label, kind: report.analysisRun ? 'excluded' : 'pending' };
  });
}

// FR22: fewer than three Indicators with data means the Project shows no score at all.
export const scoreText = (report: Pick<MemberReport, 'analysisRun' | 'contributionScore'>) => {
  if (!report.analysisRun) return 'Chưa có phân tích';
  if (report.contributionScore === null) return 'Chưa đủ dữ liệu để tính';
  return report.contributionScore.toFixed(2);
};

/** Plain words for the shown score; within 0.05 of Fair Share counts as average. */
export const scoreMeaning = (score: number) => {
  const diff = Number(score.toFixed(2)) - FAIR_SHARE;
  if (Math.abs(diff) <= 0.05 + Number.EPSILON) return 'bằng trung bình Group';
  return diff > 0 ? 'cao hơn trung bình Group' : 'thấp hơn trung bình Group';
};

export const OPEN_FLAG_STATUSES = ['OPEN', 'AWAITING_EXPLANATION'] as const;

export const openFlags = (report: Pick<MemberReport, 'flags'>) =>
  report.flags.filter((f) => (OPEN_FLAG_STATUSES as readonly string[]).includes(f.status));
