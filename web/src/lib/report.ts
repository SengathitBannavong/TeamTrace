import type {
  FlagStatus,
  GroupLabel,
  IndicatorKey,
  ReportGroup,
  RunStatus,
  SourceTask,
} from '@/api/report';
import type { FlagState } from './flag';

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

// The records each Indicator is computed from (spec/08-ai-feature.md).
export type IndicatorSource = 'tasks' | 'commits' | 'reviews' | 'peerReviews';

const SOURCE: Record<IndicatorKey, IndicatorSource> = {
  I1: 'tasks',
  I2: 'tasks',
  I3: 'commits',
  I4: 'commits',
  I5: 'reviews',
  I6: 'peerReviews',
};

export const indicatorSource = (key: IndicatorKey): IndicatorSource => SOURCE[key];

// I1 counts Done Tasks; I2 also counts overdue ones that are not Done.
export function tasksForIndicator(key: IndicatorKey, tasks: SourceTask[], now: Date): SourceTask[] {
  if (key === 'I1') return tasks.filter((t) => t.status === 'DONE');
  if (key === 'I2') return tasks.filter((t) => t.status === 'DONE' || new Date(t.deadline) < now);
  return [];
}

export const isDoneOnTime = (task: SourceTask): boolean =>
  task.doneAt !== null && new Date(task.doneAt) <= new Date(task.deadline);

export const shortSha = (sha: string): string => sha.slice(0, 7);

const FLAG_STATE: Partial<Record<FlagStatus, FlagState>> = {
  OPEN: 'open',
  AWAITING_EXPLANATION: 'awaiting',
  CONFIRMED: 'confirmed',
  REJECTED: 'rejected',
};

// AUTO_CLOSED has no badge state: the system closed it, nobody decided it.
export const flagState = (status: FlagStatus): FlagState | null => FLAG_STATE[status] ?? null;

// BR-26. Same default as project.unattributed_warn_ratio, which no screen can change.
const UNATTRIBUTED_WARN_RATIO = 0.2;

export function incompleteDataText(ratio: number | null): string | null {
  if (ratio === null || ratio <= UNATTRIBUTED_WARN_RATIO) return null;
  // One decimal, so 20.4 % does not read as "20 %, above 20 %".
  const percent = (ratio * 100).toLocaleString('vi-VN', { maximumFractionDigits: 1 });
  return `${percent}% commit chưa xác định được tác giả (ngưỡng 20%). Các commit này không được tính cho ai, nên chỉ số Git của một số thành viên có thể thấp hơn thực tế.`;
}
