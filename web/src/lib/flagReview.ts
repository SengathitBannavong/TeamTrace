import { ApiError } from '@/api/client';
import type { FlagDecision, FlagEvent } from '@/api/flags';
import type { FlagStatus } from '@/api/report';
import type { FlagState } from './flag';
import { analysisModeText, DEFAULT_K } from './report';

// spec/03-use-cases.md → Flag decision reason: 10–2000 characters.
export const REASON_MIN = 10;
export const REASON_MAX = 2000;

export function reasonError(text: string): string | null {
  const length = text.trim().length;
  if (length < REASON_MIN) return `Lý do cần ít nhất ${REASON_MIN} ký tự.`;
  if (length > REASON_MAX) return `Lý do tối đa ${REASON_MAX} ký tự.`;
  return null;
}

// spec/05-design.md → ContributionFlag lifecycle, as enforced by the server.
const ACTIONS: Record<FlagStatus, FlagDecision[]> = {
  OPEN: ['confirm', 'reject', 'request-explanation'],
  AWAITING_EXPLANATION: ['confirm', 'reject'],
  CONFIRMED: ['reopen'],
  REJECTED: ['reopen'],
  AUTO_CLOSED: [],
};

export const availableActions = (status: FlagStatus): FlagDecision[] => ACTIONS[status];

export const DECISION_LABEL: Record<FlagDecision, string> = {
  confirm: 'Xác nhận Free-rider',
  reject: 'Bác bỏ cờ',
  'request-explanation': 'Yêu cầu giải trình',
  reopen: 'Mở lại cờ',
};

export const STATUS_LABEL: Record<FlagStatus, string> = {
  OPEN: 'Mở',
  AWAITING_EXPLANATION: 'Chờ giải trình',
  CONFIRMED: 'Đã xác nhận Free-rider',
  REJECTED: 'Đã bác bỏ',
  AUTO_CLOSED: 'Hệ thống tự đóng',
};

// The server joins the reasons with '; ' and starts the model's one with this text.
const MODEL_REASON = 'Mô hình thấy ';

export function splitExplanation(explanation: string): { rules: string[]; model: string[] } {
  const reasons = explanation.split('; ');
  return {
    rules: reasons.filter((r) => !r.startsWith(MODEL_REASON)),
    model: reasons
      .filter((r) => r.startsWith(MODEL_REASON))
      .map((r) => r.slice(MODEL_REASON.length)),
  };
}

// BR-18, NFR-17: a model that did not run is not the same as one that found nothing.
export const modelSilentText = (mode?: string): string =>
  !mode
    ? 'Mô hình không gắn cờ này.'
    : mode === 'HYBRID'
      ? 'Không thấy bất thường đủ để gắn cờ.'
      : `Mô hình không chạy: ${analysisModeText(mode).hint}.`;

export const isConflict = (err: unknown): boolean =>
  err instanceof ApiError && err.code === 'VERSION_CONFLICT';

export function decisionErrorMessage(err: unknown): string {
  if (!(err instanceof ApiError)) return 'Không thể lưu quyết định.';
  if (err.code === 'VERSION_CONFLICT') return 'Cờ đã được cập nhật bởi người khác. Đang tải lại.';
  if (err.code === 'INVALID_TRANSITION') return 'Cờ không còn ở trạng thái cho phép thao tác này.';
  if (err.details.reason === 'PROJECT_CLOSED') return 'Project đã đóng, không thể quyết định.';
  return err.message;
}

// DATA_CHANGED rows repeat the status without a decision; the system writes them, not a person.
export function eventText(event: FlagEvent): string {
  if (event.fromStatus === null) return 'Hệ thống tạo cờ';
  if (event.reason === 'DATA_CHANGED') return 'Số liệu thay đổi nhiều sau khi xác nhận';
  if (event.toStatus === 'AUTO_CLOSED') return 'Hệ thống tự đóng cờ';
  const action =
    event.toStatus === 'OPEN'
      ? 'Mở lại'
      : event.toStatus === 'AWAITING_EXPLANATION'
        ? 'Yêu cầu giải trình'
        : event.toStatus === 'CONFIRMED'
          ? 'Xác nhận Free-rider'
          : 'Bác bỏ';
  return event.actorName ? `${action} bởi ${event.actorName}` : action;
}

const BADGE: Partial<Record<FlagStatus, FlagState>> = {
  OPEN: 'open',
  AWAITING_EXPLANATION: 'awaiting',
  CONFIRMED: 'confirmed',
  REJECTED: 'rejected',
};

// AUTO_CLOSED has no badge: nobody decided it.
export const badgeState = (status: FlagStatus): FlagState | null => BADGE[status] ?? null;

// FR31: ideas for the Instructor to check by other means; fixed texts, not a judgement about the Student.
const ASSESSMENTS: { codes: string[]; text: string }[] = [
  {
    codes: ['I1', 'I2'],
    text: 'Vấn đáp: yêu cầu Student trình bày các Task được giao, phần đã làm và lý do chậm hoặc chưa xong.',
  },
  {
    codes: ['I3', 'I4', 'I5'],
    text: 'Kiểm tra kiến thức: yêu cầu Student giải thích một đoạn mã của nhóm và sửa một lỗi nhỏ tại chỗ.',
  },
  {
    codes: ['I6'],
    text: 'Trao đổi riêng với từng thành viên khác để hiểu điểm Peer Review thấp.',
  },
];

const GENERAL =
  'Vấn đáp ngắn (10–15 phút) về phần việc của Student, kể cả việc ngoài GitHub như thiết kế, tài liệu.';

export function suggestedAssessments(indicators: { code: string; value: number }[]): string[] {
  const low = new Set(indicators.filter((i) => i.value < DEFAULT_K).map((i) => i.code));
  const matched = ASSESSMENTS.filter((a) => a.codes.some((code) => low.has(code)));
  return [...matched.map((a) => a.text), GENERAL];
}
