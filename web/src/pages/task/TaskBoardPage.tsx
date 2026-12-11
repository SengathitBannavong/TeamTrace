import { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { toast } from 'sonner';
import { taskApi, type Task, type TaskBoard, type TaskDraft } from '@/api/task';
import { EmptyState } from '@/components/EmptyState';
import { TaskCard } from '@/components/TaskCard';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Toaster } from '@/components/ui/sonner';
import { BOARD_COLUMNS, explainTaskError, isOverdue, taskCode, tasksByStatus } from '@/lib/task';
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
      {board.tasks.length === 0 && (
        <EmptyState
          title="Nhóm chưa có Task nào"
          description={
            isLeader
              ? 'Tạo Task đầu tiên để chia việc cho các thành viên.'
              : 'Group Leader sẽ tạo Task và giao cho các thành viên.'
          }
        />
      )}
      <KanbanBoard tasks={board.tasks} />
      <TaskFormDialog
        open={creating}
        onOpenChange={setCreating}
        members={board.members}
        onSubmit={create}
      />
    </div>
  );
}

// US-18 AC4: one column per row on a phone, four side by side on a wide screen.
function KanbanBoard({ tasks }: { tasks: Task[] }) {
  const columns = tasksByStatus(tasks);
  const now = new Date();
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {BOARD_COLUMNS.map(({ status, label }) => (
        <section
          key={status}
          aria-label={label}
          className="flex min-w-0 flex-col gap-3 rounded-xl bg-muted/50 p-3"
        >
          <h2 className="flex items-center justify-between text-sm font-semibold">
            {label}
            <span className="rounded-full bg-card px-2 py-0.5 text-xs text-secondary-foreground">
              {columns[status].length}
            </span>
          </h2>
          {columns[status].map((task) => (
            <TaskCard
              key={task.id}
              code={taskCode(task)}
              points={task.complexityPoints}
              title={task.title}
              assignee={task.assignee?.name ?? 'Chưa có người thực hiện'}
              dueDate={task.deadline}
              overdue={isOverdue(task, now)}
              className="break-words"
            />
          ))}
        </section>
      ))}
    </div>
  );
}
