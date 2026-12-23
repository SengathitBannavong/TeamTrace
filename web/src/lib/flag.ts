export type FlagState = 'open' | 'awaiting' | 'confirmed' | 'rejected';
export type FlagViewer = 'instructor' | 'student';
export type FlagTone = 'amber' | 'red' | 'gray';

type FlagLook = { label: string; tone: FlagTone; dashed: boolean };

const STUDENT_VIEW: Record<FlagState, FlagLook> = {
  open: { label: 'Cần giảng viên xem xét', tone: 'amber', dashed: false },
  awaiting: { label: 'Cần bạn giải trình', tone: 'amber', dashed: true },
  confirmed: { label: 'Giảng viên đã xác nhận', tone: 'amber', dashed: false },
  rejected: { label: 'Đã bác bỏ', tone: 'gray', dashed: false },
};

// UI-R5 / BR-22: red and the word "Free-rider" appear only once an Instructor confirmed the flag.
// A Student sees the decision in neutral wording: never red, never "Free-rider".
export function flagView(state: FlagState, viewer: FlagViewer = 'instructor'): FlagLook {
  if (viewer === 'student') return STUDENT_VIEW[state];
  switch (state) {
    case 'open':
      return { label: 'Mở', tone: 'amber', dashed: false };
    case 'awaiting':
      return { label: 'Chờ giải trình', tone: 'amber', dashed: true };
    case 'confirmed':
      return { label: 'Free-rider (đã xác nhận)', tone: 'red', dashed: false };
    case 'rejected':
      return { label: 'Đã bác bỏ', tone: 'gray', dashed: false };
  }
}
