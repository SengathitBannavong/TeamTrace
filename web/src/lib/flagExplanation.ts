import { ApiError } from '@/api/client';
import type { FlagEvent } from '@/api/flags';
import type { FlagStatus } from '@/api/report';

// spec/07-api.md → POST /flags/:flagId/explanations: content 1–2000, an https link ≤ 500.
export const CONTENT_MAX = 2000;
export const LINK_MAX = 500;

// FR30: only while the Instructor's request is open; a decided flag takes no answer.
export const canAnswer = (status: FlagStatus): boolean => status === 'AWAITING_EXPLANATION';

/** What a decided or waiting flag means for the Student, and what to do next. */
export const NEXT_STEP: Record<Exclude<FlagStatus, 'AWAITING_EXPLANATION'>, string> = {
  OPEN: 'Giảng viên chưa quyết định. Bạn sẽ nhận thông báo nếu cần giải trình.',
  CONFIRMED:
    'Giảng viên đã xác nhận cờ này sau khi xem dữ liệu. Nếu có thắc mắc, hãy trao đổi trực tiếp với giảng viên.',
  REJECTED: 'Giảng viên đã bác bỏ cờ này. Bạn không cần làm gì thêm.',
  AUTO_CLOSED: 'Hệ thống đã tự đóng cờ này. Bạn không cần làm gì thêm.',
};

function isHttps(url: string): boolean {
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

export function explanationErrors(
  content: string,
  link: string,
): { content?: string; link?: string } {
  const errors: { content?: string; link?: string } = {};
  const text = content.trim();
  if (!text) errors.content = 'Vui lòng nhập nội dung giải trình.';
  else if (text.length > CONTENT_MAX) errors.content = `Tối đa ${CONTENT_MAX} ký tự.`;

  const url = link.trim();
  if (url) {
    if (!isHttps(url)) errors.link = 'Link minh chứng phải là địa chỉ https://';
    else if (url.length > LINK_MAX) errors.link = `Link tối đa ${LINK_MAX} ký tự.`;
  }
  return errors;
}

// The Instructor's request is the reason of the latest move into AWAITING_EXPLANATION.
export function requestMessage(events: FlagEvent[]): string | null {
  const request = events.filter((e) => e.toStatus === 'AWAITING_EXPLANATION').at(-1);
  return request?.reason ?? null;
}

export function submitErrorMessage(err: unknown): string {
  if (!(err instanceof ApiError)) return 'Không thể gửi giải trình. Hãy thử lại.';
  if (err.code === 'INVALID_TRANSITION')
    return 'Giảng viên đã quyết định nên không thể gửi giải trình.';
  if (err.details.reason === 'PROJECT_CLOSED') return 'Project đã đóng, không thể gửi giải trình.';
  return err.message;
}
