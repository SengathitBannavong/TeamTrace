import { useEffect, useState, type ReactNode } from 'react';
import { taskApi, type Task, type TaskHistoryEntry } from '@/api/task';
import { TaskStatusBadge } from '@/components/TaskStatusBadge';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { formatDate } from '@/lib/date';
import { describeHistory, explainTaskError } from '@/lib/task';
import { TaskComments } from './TaskComments';

type History =
  | { state: 'loading' }
  | { state: 'ready'; entries: TaskHistoryEntry[] }
  | { state: 'error'; message: string };

type TaskDetailDialogProps = {
  task: Task | null;
  onOpenChange: (open: boolean) => void;
  actions?: ReactNode;
  canComment?: boolean;
};

export function TaskDetailDialog({
  task,
  onOpenChange,
  actions,
  canComment = false,
}: TaskDetailDialogProps) {
  return (
    <Dialog open={task !== null} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        {task && (
          <>
            <DialogHeader>
              <DialogTitle className="break-words pr-6">{task.title}</DialogTitle>
              <DialogDescription asChild>
                <div className="flex flex-wrap items-center gap-2">
                  <TaskStatusBadge status={task.status} />
                  <span>{task.complexityPoints} pts</span>
                  <span>Hạn {formatDate(task.deadline)}</span>
                  <span>· {task.assignee?.name ?? 'Chưa có người thực hiện'}</span>
                </div>
              </DialogDescription>
            </DialogHeader>
            {task.description && (
              <p className="whitespace-pre-wrap break-words text-sm">{task.description}</p>
            )}
            {actions}
            <TaskComments key={task.id} taskId={task.id} canComment={canComment} />
            <TaskHistory task={task} />
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

// Reloads whenever the Task object changes, so an edit shows up in the history at once.
function TaskHistory({ task }: { task: Task }) {
  const [history, setHistory] = useState<History>({ state: 'loading' });

  useEffect(() => {
    let current = true;
    taskApi
      .get(task.id)
      .then(({ history: entries }) => current && setHistory({ state: 'ready', entries }))
      .catch(
        (err: unknown) => current && setHistory({ state: 'error', message: explainTaskError(err) }),
      );
    return () => {
      current = false;
    };
  }, [task]);

  return (
    <details className="space-y-2 border-t pt-3">
      <summary className="cursor-pointer text-sm font-semibold">
        Lịch sử Task
        {history.state === 'ready' && (
          <span className="font-normal text-muted-foreground"> ({history.entries.length})</span>
        )}
      </summary>
      {history.state === 'loading' && <p className="text-sm">Đang tải…</p>}
      {history.state === 'error' && <p className="text-sm text-danger-fg">{history.message}</p>}
      {history.state === 'ready' &&
        (history.entries.length === 0 ? (
          <p className="text-sm text-muted-foreground">Chưa có thay đổi nào.</p>
        ) : (
          <ol className="space-y-2 text-sm">
            {history.entries.map((entry, i) => (
              <li key={i} className="break-words">
                <span className="text-muted-foreground">
                  {formatDate(new Date(entry.changedAt))} · {entry.actorName}:
                </span>{' '}
                {describeHistory(entry)}
              </li>
            ))}
          </ol>
        ))}
    </details>
  );
}
