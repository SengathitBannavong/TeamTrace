import type {
  AnalysisRunSummary,
  GroupActivityDay,
  GroupLabel,
  IndicatorCode,
  ReportGroup,
} from '@/api/report';

export const DEFAULT_FLAG_THRESHOLD = 0.5;

export const INDICATOR_LABELS: Record<IndicatorCode, string> = {
  I1: 'I1 · Điểm Complexity Points của Task hoàn thành',
  I2: 'I2 · Tỷ lệ Task hoàn thành đúng hạn',
  I3: 'I3 · Ngày có commit',
  I4: 'I4 · Dòng thay đổi đã lọc (tối đa 1.000/commit)',
  I5: 'I5 · Review PR của thành viên khác',
  I6: 'I6 · Điểm Peer Review trung bình',
};

export function groupLabelText(label: GroupLabel): string {
  switch (label) {
    case 'INSUFFICIENT_DATA':
      return 'Chưa đủ dữ liệu';
    case 'TOO_EARLY':
      return 'Còn quá sớm để phân tích';
    case 'WORK_CONCENTRATED':
      return 'Tập trung công việc';
    default:
      return 'Chưa có nhãn';
  }
}

export function countOpenFlags(group: ReportGroup): number {
  return group.members.filter(
    ({ flag }) => flag?.status === 'OPEN' || flag?.status === 'AWAITING_EXPLANATION',
  ).length;
}

export function isExcluded(group: ReportGroup, code: IndicatorCode): boolean {
  return group.excludedIndicators.includes(code);
}

export function hasGroupAnalysis(
  groupAnalysis: AnalysisRunSummary | null | undefined,
  projectAnalysis: AnalysisRunSummary | null | undefined,
): boolean {
  return groupAnalysis === null ? false : groupAnalysis !== undefined || projectAnalysis != null;
}

export function fillMissingActivityDays(days: GroupActivityDay[]): GroupActivityDay[] {
  const sorted = [...days].sort((a, b) => a.date.localeCompare(b.date));
  if (sorted.length < 2) return sorted;

  const totals = new Map(sorted.map((day) => [day.date, day]));
  const result: GroupActivityDay[] = [];
  const current = new Date(`${sorted[0].date}T00:00:00.000Z`);
  const end = new Date(`${sorted[sorted.length - 1].date}T00:00:00.000Z`);
  if (Number.isNaN(current.getTime()) || Number.isNaN(end.getTime())) return sorted;

  while (current <= end) {
    const date = current.toISOString().slice(0, 10);
    result.push(totals.get(date) ?? { date, commits: 0, tasksDone: 0, reviews: 0 });
    current.setUTCDate(current.getUTCDate() + 1);
  }
  return result;
}

export function maxActivity(days: GroupActivityDay[]): number {
  return Math.max(1, ...days.map((day) => Math.max(day.commits, day.tasksDone, day.reviews)));
}
