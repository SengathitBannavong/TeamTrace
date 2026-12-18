import type { FlagStatus, GroupLabel, IndicatorKey, ReportGroup, RunStatus } from '@/api/report';

export const INDICATORS: { key: IndicatorKey; label: string }[] = [
  { key: 'I1', label: 'I1 · Points Done' },
  { key: 'I2', label: 'I2 · Đúng hạn' },
  { key: 'I3', label: 'I3 · Ngày có commit' },
  { key: 'I4', label: 'I4 · Dòng thay đổi' },
  { key: 'I5', label: 'I5 · Review PR' },
  { key: 'I6', label: 'I6 · Peer Review' },
];

// Default threshold k (BR-17) until the report returns flagThresholdK.
export const DEFAULT_K = 0.5;

const OPEN_STATUSES: FlagStatus[] = ['OPEN', 'AWAITING_EXPLANATION'];

export const countOpenFlags = (group: Pick<ReportGroup, 'members'>): number =>
  group.members.filter((m) => m.flag !== null && OPEN_STATUSES.includes(m.flag.status)).length;

const LABEL_TEXT: Record<GroupLabel, string> = {
  INSUFFICIENT_DATA: 'Chưa đủ dữ liệu',
  TOO_EARLY: 'Còn quá sớm',
  WORK_CONCENTRATED: 'Tập trung công việc',
};

export const groupLabelText = (label: GroupLabel | null): string =>
  label ? LABEL_TEXT[label] : 'Không có nhãn';

export const isRunFinished = (status: RunStatus): boolean => status !== 'RUNNING';

export const isExcluded = (group: Pick<ReportGroup, 'excludedIndicators'>, key: IndicatorKey) =>
  group.excludedIndicators.includes(key);

export const maxActivity = (days: { commits: number; tasksDone: number; reviews: number }[]) =>
  Math.max(1, ...days.flatMap((d) => [d.commits, d.tasksDone, d.reviews]));
