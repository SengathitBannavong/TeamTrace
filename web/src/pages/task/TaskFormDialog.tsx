import { useState, type FormEvent } from 'react';
import { ApiError } from '@/api/client';
import {
  taskApi,
  type GroupMember,
  type SuggestResult,
  type Task,
  type TaskDraft,
} from '@/api/task';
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
  groupId: string;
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
  groupId,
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
            groupId={groupId}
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
  groupId: string;
  members: GroupMember[];
  initial: TaskForm;
  submitLabel: string;
  onCancel: () => void;
  onSubmit: (draft: TaskDraft) => Promise<void>;
};

function TaskFormBody({
  groupId,
  members,
  initial,
  submitLabel,
  onCancel,
  onSubmit,
}: TaskFormBodyProps) {
  const [form, setForm] = useState<TaskForm>(initial);
  const [errors, setErrors] = useState<TaskFormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // UC28: suggestion is for reference only; 404 means the feature is off on this server.
  const [suggestOff, setSuggestOff] = useState(false);
  const [suggesting, setSuggesting] = useState(false);
  const [suggestion, setSuggestion] = useState<SuggestResult | null>(null);

  const noTitle = form.title.trim() === '';

  async function suggestPoints() {
    setSuggesting(true);
    setSuggestion(null);
    try {
      setSuggestion(
        await taskApi.suggestPoints(groupId, {
          title: form.title.trim(),
          description: form.description.trim(),
        }),
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 404) setSuggestOff(true);
      else setSuggestion({ suggestion: null, message: explainTaskError(err) });
    } finally {
      setSuggesting(false);
    }
  }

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
        {suggestOff ? (
          <p role="status" className="pt-1 text-sm text-muted-foreground">
            Hệ thống này chưa bật gợi ý bằng AI. Hãy tự chọn điểm.
          </p>
        ) : (
          <div className="space-y-1.5 pt-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={suggesting || noTitle}
              aria-describedby={noTitle ? 'suggest-hint' : undefined}
              onClick={() => void suggestPoints()}
            >
              {suggesting ? 'Đang gợi ý…' : 'Gợi ý điểm'}
            </Button>
            {noTitle && (
              <p id="suggest-hint" className="text-xs text-muted-foreground">
                Nhập tên Task để AI gợi ý điểm. Mô tả càng rõ, gợi ý càng sát.
              </p>
            )}
            {suggestion?.suggestion === null && (
              <p role="status" className="text-sm text-muted-foreground">
                {suggestion.message}
              </p>
            )}
            {suggestion?.suggestion && (
              <div className="space-y-1 text-sm">
                {suggestion.suggestion.overFive ? (
                  <>
                    <p>Task này lớn hơn 5 điểm. Nên tách thành:</p>
                    <ul className="list-disc space-y-0.5 pl-5">
                      {suggestion.suggestion.splitParts.map((part) => (
                        <li key={part}>{part}</li>
                      ))}
                    </ul>
                  </>
                ) : (
                  <div className="flex items-center gap-2">
                    <span>Gợi ý: {suggestion.suggestion.points} điểm</span>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => set('complexityPoints', suggestion.suggestion!.points)}
                    >
                      Dùng điểm này
                    </Button>
                  </div>
                )}
                <p className="text-muted-foreground">{suggestion.suggestion.reason}</p>
              </div>
            )}
          </div>
        )}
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
