import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useParams } from 'react-router';
import { toast } from 'sonner';
import { taskApi, type Task, type TaskAction, type TaskBoard, type TaskDraft } from '@/api/task';
import { EmptyState } from '@/components/EmptyState';
import { TaskCard } from '@/components/TaskCard';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Toaster } from '@/components/ui/sonner';
import {
  ACTION_DONE,
  ACTION_LABEL,
  BOARD_COLUMNS,
  actionsFor,
  explainTaskError,
  isOverdue,
  taskCode,
  tasksByStatus,
} from '@/lib/task';
import { ReturnTaskDialog } from './ReturnTaskDialog';
import { TaskFormDialog } from './TaskFormDialog';

type Load =
  { state: 'loading' } | { state: 'ready'; board: TaskBoard } | { state: 'error'; message: string };

export function TaskBoardPage() {
  const { groupId = '' } = useParams();
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [creating, setCreating] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [returning, setReturning] = useState<Task | null>(null);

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

  const updateTasks = (change: (tasks: Task[]) => Task[]) =>
    setLoad((l) =>
      l.state === 'ready' ? { ...l, board: { ...l.board, tasks: change(l.board.tasks) } } : l,
    );

  async function create(draft: TaskDraft) {
    const { task } = await taskApi.create(groupId, draft);
    setCreating(false);
    updateTasks((tasks) => [...tasks, task]);
    toast.success(`Đã tạo Task "${task.title}" và báo cho người thực hiện.`);
  }

  // The card moves column because the Task is replaced by the one the server returns.
  async function move(task: Task, action: TaskAction, reason?: string) {
    setBusyTaskId(task.id);
    try {
      const { task: moved } = await taskApi.move(task.id, action, reason);
      updateTasks((tasks) => tasks.map((t) => (t.id === moved.id ? moved : t)));
      setReturning(null);
      toast.success(ACTION_DONE[action]);
    } catch (err) {
      toast.error(explainTaskError(err));
    } finally {
      setBusyTaskId(null);
    }
  }

  const actionsOf = (task: Task) => {
    const actions = actionsFor(task, board);
    if (actions.length === 0) return undefined;
    return (
      <div className="flex flex-wrap gap-2 pt-1">
        {actions.map((action) => (
          <Button
            key={action}
            size="sm"
            variant={action === 'start' || action === 'return' ? 'outline' : 'primary'}
            disabled={busyTaskId === task.id}
            onClick={() => (action === 'return' ? setReturning(task) : void move(task, action))}
          >
            {ACTION_LABEL[action]}
          </Button>
        ))}
      </div>
    );
  };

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
      <KanbanBoard tasks={board.tasks} actionsOf={actionsOf} />
      <ReturnTaskDialog
        taskTitle={returning?.title ?? null}
        busy={busyTaskId !== null && busyTaskId === returning?.id}
        onOpenChange={(open) => !open && setReturning(null)}
        onSubmit={(reason) => returning && void move(returning, 'return', reason)}
      />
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
type KanbanBoardProps = { tasks: Task[]; actionsOf: (task: Task) => ReactNode };

function KanbanBoard({ tasks, actionsOf }: KanbanBoardProps) {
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
              action={actionsOf(task)}
              className="break-words"
            />
          ))}
        </section>
      ))}
    </div>
  );
}
