export type FlagState = 'open' | 'awaiting' | 'confirmed' | 'rejected';
export type FlagViewer = 'instructor' | 'student';
export type FlagTone = 'amber' | 'red' | 'gray';

// UI-R5 / BR-22: red and the word "Free-rider" appear only once an Instructor confirmed the flag.
// A Student always sees neutral amber wording, whatever the state.
export function flagView(
  state: FlagState,
  viewer: FlagViewer = 'instructor',
): { label: string; tone: FlagTone; dashed: boolean } {
  if (viewer === 'student')
    return { label: 'Cần giảng viên xem xét', tone: 'amber', dashed: false };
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
