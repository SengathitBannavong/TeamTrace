import { ApiError } from '@/api/client';
import type {
  ComplexityPoints,
  Task,
  TaskAction,
  TaskBoard,
  TaskChange,
  TaskHistoryEntry,
  TaskStatus,
} from '@/api/task';
import { formatDate } from '@/lib/date';

export const COMPLEXITY_POINTS: ComplexityPoints[] = [1, 2, 3, 5];

export const BOARD_COLUMNS: { status: TaskStatus; label: string }[] = [
  { status: 'TODO', label: 'To Do' },
  { status: 'IN_PROGRESS', label: 'In Progress' },
  { status: 'IN_REVIEW', label: 'In Review' },
  { status: 'DONE', label: 'Done' },
];

// Open work: nearest deadline first. Done: latest finished first.
export function tasksByStatus(tasks: Task[]): Record<TaskStatus, Task[]> {
  const columns: Record<TaskStatus, Task[]> = {
    TODO: [],
    IN_PROGRESS: [],
    IN_REVIEW: [],
    DONE: [],
  };
  for (const task of tasks) columns[task.status].push(task);
  const time = (iso: string | null) => (iso ? new Date(iso).getTime() : 0);
  for (const column of [columns.TODO, columns.IN_PROGRESS, columns.IN_REVIEW]) {
    column.sort((a, b) => time(a.deadline) - time(b.deadline));
  }
  columns.DONE.sort((a, b) => time(b.doneAt) - time(a.doneAt));
  return columns;
}

export const isOverdue = (task: Task, now: Date = new Date()): boolean =>
  task.status !== 'DONE' && new Date(task.deadline).getTime() < now.getTime();

// memberId '' means everyone.
export type TaskFilter = { memberId: string; overdueOnly: boolean };
export const NO_FILTER: TaskFilter = { memberId: '', overdueOnly: false };

export const filterTasks = (tasks: Task[], filter: TaskFilter, now: Date = new Date()): Task[] =>
  tasks.filter(
    (task) =>
      (!filter.memberId || task.assignee?.memberId === filter.memberId) &&
      (!filter.overdueOnly || isOverdue(task, now)),
  );

// Tasks have no number of their own; a short id is enough to tell cards apart.
export const taskCode = (task: Task): string => `T-${task.id.slice(0, 4).toUpperCase()}`;

// The form picks a day; the deadline is the end of that day in Asia/Ho_Chi_Minh, like the Project period.
export const deadlineFromDay = (day: string): string => `${day}T23:59:59+07:00`;

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export const dayOfDeadline = (deadline: string): string =>
  new Date(new Date(deadline).getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);

// BR-11: only the Group Leader edits or deletes, and never a Done Task.
export const canManage = (task: Task, viewer: TaskBoard['viewer']): boolean =>
  viewer.role === 'LEADER' && task.status !== 'DONE';

const STATUS_LABEL: Record<TaskStatus, string> = {
  TODO: 'To Do',
  IN_PROGRESS: 'In Progress',
  IN_REVIEW: 'In Review',
  DONE: 'Done',
};

const FIELD_LABEL: Record<TaskChange['field'], string> = {
  title: 'tên',
  description: 'mô tả',
  deadline: 'hạn chót',
  complexityPoints: 'Complexity Points',
  assignee: 'người thực hiện',
};

function describeChange(change: TaskChange): string {
  if (change.field === 'description') return 'sửa mô tả';
  const show = (value: string | number | null) =>
    value === null ? '—' : change.field === 'deadline' ? formatDate(String(value)) : String(value);
  return `${FIELD_LABEL[change.field]}: ${show(change.from)} → ${show(change.to)}`;
}

export function describeHistory(entry: TaskHistoryEntry): string {
  if (entry.kind === 'EDIT') return `Sửa Task — ${entry.changes.map(describeChange).join('; ')}`;
  const move = `${STATUS_LABEL[entry.fromStatus]} → ${STATUS_LABEL[entry.toStatus]}`;
  return entry.reason ? `${move}. Lý do: ${entry.reason}` : move;
}

export const ACTION_LABEL: Record<TaskAction, string> = {
  start: 'Bắt đầu',
  submit: 'Gửi duyệt',
  confirm: 'Xác nhận Done',
  return: 'Trả lại',
};

export const ACTION_DONE: Record<TaskAction, string> = {
  start: 'Đã chuyển Task sang In Progress.',
  submit: 'Đã gửi Task để duyệt.',
  confirm: 'Đã xác nhận Task Done.',
  return: 'Đã trả lại Task cho người thực hiện.',
};

// spec/07-api.md → POST /tasks/:taskId/return
export const RETURN_REASON = { min: 5, max: 500 };

export const isValidReturnReason = (reason: string): boolean => {
  const length = reason.trim().length;
  return length >= RETURN_REASON.min && length <= RETURN_REASON.max;
};

// Which buttons to show; the server still checks every action (BR-10).
export function actionsFor(
  task: Task,
  { viewer, members }: Pick<TaskBoard, 'viewer' | 'members'>,
): TaskAction[] {
  if (viewer.memberId === null) return [];
  const isAssignee = task.assignee?.memberId === viewer.memberId;
  if (isAssignee && task.status === 'TODO') return ['start'];
  if (isAssignee && task.status === 'IN_PROGRESS') return ['submit'];
  if (isAssignee || task.status !== 'IN_REVIEW') return [];
  const assigneeIsLeader = members.some(
    (m) => m.isLeader && m.memberId === task.assignee?.memberId,
  );
  const confirmer = viewer.role === 'LEADER' || (viewer.role === 'MEMBER' && assigneeIsLeader);
  return confirmer ? ['confirm', 'return'] : [];
}

export type TaskForm = {
  title: string;
  description: string;
  day: string;
  complexityPoints: ComplexityPoints | null;
  assigneeMemberId: string;
};

export type TaskFormErrors = Partial<Record<keyof TaskForm, string>>;

// Same limits as the server (spec/07-api.md → POST /groups/:groupId/tasks); the server still checks.
export function validateTaskForm(form: TaskForm): TaskFormErrors {
  const errors: TaskFormErrors = {};
  const title = form.title.trim();
  if (title.length < 3 || title.length > 200) errors.title = 'Tên Task cần từ 3 đến 200 ký tự.';
  if (form.description.trim().length > 5000) errors.description = 'Mô tả tối đa 5000 ký tự.';
  if (!form.day) errors.day = 'Hãy chọn hạn chót.';
  if (form.complexityPoints === null) errors.complexityPoints = 'Hãy chọn Complexity Points.';
  if (!form.assigneeMemberId) errors.assigneeMemberId = 'Hãy chọn người thực hiện.';
  return errors;
}

const FIELD_MESSAGES: Record<string, string> = {
  deadline: 'Hạn chót phải nằm trong thời gian của Project. Hãy chọn ngày khác.',
  assigneeMemberId:
    'Người thực hiện không còn là thành viên của nhóm. Hãy tải lại trang và chọn người khác.',
  complexityPoints: 'Complexity Points chỉ được là 1, 2, 3 hoặc 5.',
  content: 'Bình luận cần có từ 1 đến 2000 ký tự.',
  links: 'Mỗi link phải là URL HTTP hoặc HTTPS hợp lệ (tối đa 2048 ký tự).',
};

// UI-R7: every message says the cause and what to do next.
export function explainTaskError(err: unknown): string {
  if (!(err instanceof ApiError))
    return 'Không kết nối được máy chủ. Hãy kiểm tra mạng và thử lại.';
  const fields = err.details.fields;
  if (err.code === 'VALIDATION_ERROR' && Array.isArray(fields)) {
    const path = (fields[0] as { path?: unknown[] } | undefined)?.path?.[0];
    if (typeof path === 'string' && FIELD_MESSAGES[path]) return FIELD_MESSAGES[path];
    return 'Thông tin chưa hợp lệ. Hãy kiểm tra lại các trường.';
  }
  if (err.code === 'INVALID_TRANSITION') {
    return 'Task đã được người khác chuyển trạng thái. Hãy tải lại trang để xem trạng thái mới.';
  }
  if (err.code === 'RATE_LIMITED') return err.message;
  if (err.details.reason === 'TASK_DONE') {
    return 'Task đã Done nên không thể sửa hoặc xoá. Hãy tải lại trang để xem trạng thái mới.';
  }
  if (err.details.reason === 'PROJECT_CLOSED') {
    return 'Project đã đóng nên không thể thay đổi Task. Hãy liên hệ Giảng viên nếu cần.';
  }
  if (err.status === 403) return 'Bạn không có quyền thực hiện thao tác này với Task.';
  if (err.status === 404) {
    return 'Không tìm thấy nhóm hoặc Task, hoặc bạn không có quyền xem. Hãy tải lại trang.';
  }
  return 'Có lỗi không mong muốn. Hãy thử lại sau ít phút.';
}
