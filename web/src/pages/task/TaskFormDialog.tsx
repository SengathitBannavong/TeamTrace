import { useState, type FormEvent } from 'react';
import type { GroupMember, Task, TaskDraft } from '@/api/task';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import {
  COMPLEXITY_POINTS,
  dayOfDeadline,
  deadlineFromDay,
  explainTaskError,
  validateTaskForm,
  type TaskForm,
  type TaskFormErrors,
} from '@/lib/task';

type TaskFormDialogProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  members: GroupMember[];
  task?: Task;
  onSubmit: (draft: TaskDraft) => Promise<void>;
};

const emptyForm: TaskForm = {
  title: '',
  description: '',
  day: '',
  complexityPoints: null,
  assigneeMemberId: '',
};

function FieldError({ message }: { message?: string }) {
  return message ? <p className="text-xs text-danger-fg">{message}</p> : null;
}

const formOf = (task?: Task): TaskForm =>
  task
    ? {
        title: task.title,
        description: task.description ?? '',
        day: dayOfDeadline(task.deadline),
        complexityPoints: task.complexityPoints,
        assigneeMemberId: task.assignee?.memberId ?? '',
      }
    : emptyForm;

export function TaskFormDialog({
  open,
  onOpenChange,
  members,
  task,
  onSubmit,
}: TaskFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{task ? 'Sửa Task' : 'Tạo Task'}</DialogTitle>
          <DialogDescription>
            Hạn chót phải nằm trong thời gian của Project. Complexity Points chọn 1, 2, 3 hoặc 5.
          </DialogDescription>
        </DialogHeader>
        {open && (
          <TaskFormBody
            members={members}
            initial={formOf(task)}
            submitLabel={task ? 'Lưu thay đổi' : 'Tạo Task'}
            onCancel={() => onOpenChange(false)}
            onSubmit={onSubmit}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}

type TaskFormBodyProps = {
  members: GroupMember[];
  initial: TaskForm;
  submitLabel: string;
  onCancel: () => void;
  onSubmit: (draft: TaskDraft) => Promise<void>;
};

function TaskFormBody({ members, initial, submitLabel, onCancel, onSubmit }: TaskFormBodyProps) {
  const [form, setForm] = useState<TaskForm>(initial);
  const [errors, setErrors] = useState<TaskFormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const set = <K extends keyof TaskForm>(key: K, value: TaskForm[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const found = validateTaskForm(form);
    setErrors(found);
    if (Object.keys(found).length > 0 || form.complexityPoints === null) return;
    setBusy(true);
    setServerError(null);
    try {
      await onSubmit({
        title: form.title.trim(),
        description: form.description.trim() || null,
        deadline: deadlineFromDay(form.day),
        complexityPoints: form.complexityPoints,
        assigneeMemberId: form.assigneeMemberId,
      });
    } catch (err) {
      setServerError(explainTaskError(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="space-y-4" onSubmit={(e) => void submit(e)} noValidate>
      <div className="space-y-1.5">
        <Label htmlFor="task-title">Tên Task</Label>
        <Input
          id="task-title"
          value={form.title}
          maxLength={200}
          aria-invalid={Boolean(errors.title)}
          onChange={(e) => set('title', e.target.value)}
        />
        <FieldError message={errors.title} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="task-description">Mô tả</Label>
        <Textarea
          id="task-description"
          value={form.description}
          maxLength={5000}
          rows={3}
          aria-invalid={Boolean(errors.description)}
          onChange={(e) => set('description', e.target.value)}
        />
        <FieldError message={errors.description} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="task-deadline">Hạn chót</Label>
          <Input
            id="task-deadline"
            type="date"
            value={form.day}
            aria-invalid={Boolean(errors.day)}
            onChange={(e) => set('day', e.target.value)}
          />
          <FieldError message={errors.day} />
        </div>
        <div className="space-y-1.5">
          <Label id="task-assignee-label">Người thực hiện</Label>
          <Select
            value={form.assigneeMemberId}
            onValueChange={(value) => set('assigneeMemberId', value)}
          >
            <SelectTrigger
              className="w-full"
              aria-labelledby="task-assignee-label"
              aria-invalid={Boolean(errors.assigneeMemberId)}
            >
              <SelectValue placeholder="Chọn thành viên" />
            </SelectTrigger>
            <SelectContent>
              {members.map((m) => (
                <SelectItem key={m.memberId} value={m.memberId}>
                  {m.name}
                  {m.isLeader ? ' (Leader)' : ''}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FieldError message={errors.assigneeMemberId} />
        </div>
      </div>
      <div className="space-y-1.5">
        <Label id="task-points-label">Complexity Points</Label>
        <div role="radiogroup" aria-labelledby="task-points-label" className="flex gap-2">
          {COMPLEXITY_POINTS.map((p) => (
            <Button
              key={p}
              type="button"
              role="radio"
              aria-checked={form.complexityPoints === p}
              variant={form.complexityPoints === p ? 'primary' : 'outline'}
              className="w-12"
              onClick={() => set('complexityPoints', p)}
            >
              {p}
            </Button>
          ))}
        </div>
        <FieldError message={errors.complexityPoints} />
      </div>
      {serverError && (
        <p role="alert" className="text-sm text-danger-fg">
          {serverError}
        </p>
      )}
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onCancel}>
          Huỷ
        </Button>
        <Button type="submit" disabled={busy}>
          {busy ? 'Đang lưu…' : submitLabel}
        </Button>
      </DialogFooter>
    </form>
  );
}
