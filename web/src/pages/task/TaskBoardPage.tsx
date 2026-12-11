import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { toast } from 'sonner';
import { taskApi, type TaskBoard, type TaskDraft } from '@/api/task';
import { EmptyState } from '@/components/EmptyState';
import { TaskStatusBadge } from '@/components/TaskStatusBadge';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Toaster } from '@/components/ui/sonner';
import { formatDate } from '@/lib/date';
import { explainTaskError } from '@/lib/task';
import { TaskFormDialog } from './TaskFormDialog';

type Load =
  { state: 'loading' } | { state: 'ready'; board: TaskBoard } | { state: 'error'; message: string };

export function TaskBoardPage() {
  const { groupId = '' } = useParams();
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [creating, setCreating] = useState(false);

  const refresh = useCallback(
    () =>
      taskApi
        .board(groupId)
        .then((board) => setLoad({ state: 'ready', board }))
        .catch((err: unknown) => setLoad({ state: 'error', message: explainTaskError(err) })),
    [groupId],
  );

  useEffect(() => {
    void refresh();
  }, [refresh]);

  if (load.state === 'loading') return <p className="text-sm">Đang tải…</p>;
  if (load.state === 'error') {
    return (
      <Alert variant="destructive">
        <AlertTitle>Không tải được bảng Task</AlertTitle>
        <AlertDescription>{load.message}</AlertDescription>
      </Alert>
    );
  }

  const { board } = load;
  // UI only; the server decides who may create (US-15 AC4).
  const isLeader = board.viewer.role === 'LEADER';

  async function create(draft: TaskDraft) {
    const { task } = await taskApi.create(groupId, draft);
    setCreating(false);
    setLoad({ state: 'ready', board: { ...board, tasks: [...board.tasks, task] } });
    toast.success(`Đã tạo Task "${task.title}" và báo cho người thực hiện.`);
  }

  return (
    <div className="space-y-4">
      <Toaster />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Bảng Task của nhóm</h1>
        {isLeader && <Button onClick={() => setCreating(true)}>Tạo Task</Button>}
      </div>
      {board.tasks.length === 0 ? (
        <EmptyState
          title="Nhóm chưa có Task nào"
          description={
            isLeader
              ? 'Tạo Task đầu tiên để chia việc cho các thành viên.'
              : 'Group Leader sẽ tạo Task và giao cho các thành viên.'
          }
        />
      ) : (
        <ul className="divide-y rounded-lg border bg-card">
          {board.tasks.map((task) => (
            <li key={task.id} className="flex flex-wrap items-center gap-2 p-3 text-sm">
              <span className="min-w-0 flex-1 font-semibold">{task.title}</span>
              <span className="text-secondary-foreground">{task.assignee?.name}</span>
              <span className="text-secondary-foreground">Hạn {formatDate(task.deadline)}</span>
              <span>{task.complexityPoints} pts</span>
              <TaskStatusBadge status={task.status} />
            </li>
          ))}
        </ul>
      )}
      <TaskFormDialog
        open={creating}
        onOpenChange={setCreating}
        members={board.members}
        onSubmit={create}
      />
    </div>
  );
}
