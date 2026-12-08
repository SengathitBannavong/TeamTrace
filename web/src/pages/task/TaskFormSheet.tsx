import { useState, type FormEvent } from 'react';
import { ApiError } from '@/api/client';
import {
  COMPLEXITY_POINTS,
  taskApi,
  type ComplexityPoints,
  type GroupMember,
  type ProjectInfo,
  type Task,
} from '@/api/tasks';
import { Button } from '@/components/ui/button';

const inputClass =
  'w-full rounded-md border border-input bg-card px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring';

export function formatTaskCreateError(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.code === 'FORBIDDEN') {
      return 'Chỉ Nhóm trưởng mới có quyền tạo nhiệm vụ.';
    }
    if (err.code === 'CONFLICT' && err.details.reason === 'PROJECT_CLOSED') {
      return 'Dự án đã đóng, không thể tạo nhiệm vụ mới.';
    }
    if (err.code === 'VALIDATION_ERROR') {
      const fields = err.details.fields as { path?: unknown[] }[] | undefined;
      const field = fields?.[0]?.path?.[0];
      if (field === 'deadline') {
        return 'Hạn hoàn thành phải nằm trong thời gian của dự án.';
      }
      if (field === 'complexityPoints') {
        return 'Điểm độ phức tạp chỉ được chọn 1, 2, 3 hoặc 5.';
      }
      if (field === 'assigneeMemberId') {
        return 'Người thực hiện phải là thành viên đang hoạt động trong nhóm.';
      }
      if (field === 'title') {
        return 'Tiêu đề nhiệm vụ phải có từ 3 đến 200 ký tự.';
      }
      return 'Dữ liệu nhiệm vụ không hợp lệ. Vui lòng kiểm tra lại.';
    }
  }
  return 'Không thể tạo nhiệm vụ. Vui lòng thử lại.';
}

export function validateTaskFormInput(input: {
  title: string;
  assigneeMemberId: string;
  deadline: string;
  complexityPoints: number;
  projectStartDate: string;
  projectEndDate: string;
}): string | null {
  const title = input.title.trim();
  if (title.length < 3 || title.length > 200) {
    return 'Tiêu đề nhiệm vụ phải có từ 3 đến 200 ký tự.';
  }
  if (!input.assigneeMemberId) {
    return 'Vui lòng chọn thành viên thực hiện.';
  }
  if (!input.deadline) {
    return 'Vui lòng chọn hạn hoàn thành.';
  }
  const startDay = input.projectStartDate.slice(0, 10);
  const endDay = input.projectEndDate.slice(0, 10);
  if (input.deadline < startDay || input.deadline > endDay) {
    return `Hạn hoàn thành phải nằm trong khoảng ${startDay} đến ${endDay}.`;
  }
  if (!(COMPLEXITY_POINTS as readonly number[]).includes(input.complexityPoints)) {
    return 'Điểm độ phức tạp chỉ được chọn 1, 2, 3 hoặc 5.';
  }
  return null;
}

type TaskFormSheetProps = {
  groupId: string;
  project: ProjectInfo;
  members: GroupMember[];
  onClose: () => void;
  onCreated: (task: Task) => void;
};

export function TaskFormSheet({
  groupId,
  project,
  members,
  onClose,
  onCreated,
}: TaskFormSheetProps) {
  const activeMembers = members.filter((m) => m.status === 'ACTIVE');
  const startDay = project.startDate.slice(0, 10);
  const endDay = project.endDate.slice(0, 10);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [assigneeMemberId, setAssigneeMemberId] = useState(activeMembers[0]?.id ?? '');
  const [deadline, setDeadline] = useState(endDay);
  const [complexityPoints, setComplexityPoints] = useState<ComplexityPoints>(3);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (submitting) return;

    const clientError = validateTaskFormInput({
      title,
      assigneeMemberId,
      deadline,
      complexityPoints,
      projectStartDate: project.startDate,
      projectEndDate: project.endDate,
    });
    if (clientError) {
      setError(clientError);
      return;
    }

    setError(null);
    setSubmitting(true);
    try {
      const { task } = await taskApi.createTask(groupId, {
        title: title.trim(),
        description: description.trim() ? description.trim() : null,
        deadline: `${deadline}T23:59:59.000Z`,
        complexityPoints,
        assigneeMemberId,
      });
      onCreated(task);
    } catch (err) {
      setError(formatTaskCreateError(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="create-task-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
    >
      <div className="w-full max-w-lg rounded-lg border bg-card p-6 shadow-lg">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="create-task-title" className="text-lg font-semibold">
            Tạo nhiệm vụ mới
          </h2>
          <Button type="button" variant="ghost" size="sm" onClick={onClose} disabled={submitting}>
            Đóng
          </Button>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          <label className="block space-y-1 text-sm">
            <span>Tiêu đề nhiệm vụ</span>
            <input
              type="text"
              required
              minLength={3}
              maxLength={200}
              placeholder="Ví dụ: Thiết kế API đăng nhập"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className={inputClass}
            />
          </label>

          <label className="block space-y-1 text-sm">
            <span>Mô tả (tùy chọn)</span>
            <textarea
              rows={3}
              maxLength={5000}
              placeholder="Chi tiết công việc cần thực hiện…"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className={inputClass}
            />
          </label>

          <label className="block space-y-1 text-sm">
            <span>Thành viên thực hiện</span>
            <select
              required
              value={assigneeMemberId}
              onChange={(e) => setAssigneeMemberId(e.target.value)}
              className={inputClass}
            >
              {activeMembers.map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name} ({member.isLeader ? 'Nhóm trưởng' : 'Thành viên'})
                </option>
              ))}
            </select>
          </label>

          <label className="block space-y-1 text-sm">
            <span>
              Hạn hoàn thành ({startDay} – {endDay})
            </span>
            <input
              type="date"
              required
              min={startDay}
              max={endDay}
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
              className={inputClass}
            />
          </label>

          <fieldset className="space-y-1 text-sm">
            <legend>Điểm độ phức tạp</legend>
            <div className="grid grid-cols-4 gap-2 pt-1">
              {COMPLEXITY_POINTS.map((pts) => (
                <button
                  key={pts}
                  type="button"
                  aria-pressed={complexityPoints === pts}
                  onClick={() => setComplexityPoints(pts)}
                  className={
                    'rounded-md border px-3 py-2 text-sm font-medium transition-colors ' +
                    (complexityPoints === pts
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-input bg-card hover:bg-muted')
                  }
                >
                  {pts} điểm
                </button>
              ))}
            </div>
          </fieldset>

          {error && (
            <p role="alert" className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger-fg">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" onClick={onClose} disabled={submitting}>
              Hủy
            </Button>
            <Button type="submit" disabled={submitting || activeMembers.length === 0}>
              {submitting ? 'Đang tạo…' : 'Tạo nhiệm vụ'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
