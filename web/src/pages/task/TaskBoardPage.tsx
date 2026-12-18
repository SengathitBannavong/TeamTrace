import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { useParams, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { taskApi, type Task, type TaskAction, type TaskBoard, type TaskDraft } from '@/api/task';
import { ConfirmDialog } from '@/components/ConfirmDialog';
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
  canManage,
  explainTaskError,
  isOverdue,
  taskCode,
  tasksByStatus,
} from '@/lib/task';
import { ReturnTaskDialog } from './ReturnTaskDialog';
import { TaskDetailDialog } from './TaskDetailDialog';
import { TaskFormDialog } from './TaskFormDialog';

type Load =
  { state: 'loading' } | { state: 'ready'; board: TaskBoard } | { state: 'error'; message: string };

export function TaskBoardPage() {
  const { groupId = '' } = useParams();
  const [searchParams] = useSearchParams();
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [creating, setCreating] = useState(false);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [returning, setReturning] = useState<Task | null>(null);
  const [viewingId, setViewingId] = useState<string | null>(() => searchParams.get('taskId'));
  const [editing, setEditing] = useState<Task | null>(null);
  const [deleting, setDeleting] = useState<Task | null>(null);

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

  const viewing = board.tasks.find((t) => t.id === viewingId) ?? null;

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

  async function update(task: Task, draft: TaskDraft) {
    const { task: updated } = await taskApi.update(task.id, draft);
    setEditing(null);
    updateTasks((tasks) => tasks.map((t) => (t.id === updated.id ? updated : t)));
    toast.success('Đã lưu thay đổi của Task.');
  }

  async function remove(task: Task) {
    try {
      await taskApi.remove(task.id);
      setViewingId(null);
      updateTasks((tasks) => tasks.filter((t) => t.id !== task.id));
      toast.success(`Đã xoá Task "${task.title}".`);
    } catch (err) {
      toast.error(explainTaskError(err));
    }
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
    return (
      <div className="flex flex-wrap gap-2 pt-1">
        <Button size="sm" variant="ghost" onClick={() => setViewingId(task.id)}>
          Chi tiết
        </Button>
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
      <TaskDetailDialog
        task={viewing}
        onOpenChange={(open) => !open && setViewingId(null)}
        canComment={board.viewer.memberId !== null}
        actions={
          viewing &&
          canManage(viewing, board.viewer) && (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => setEditing(viewing)}>
                Sửa
              </Button>
              <Button size="sm" variant="destructive" onClick={() => setDeleting(viewing)}>
                Xoá
              </Button>
            </div>
          )
        }
      />
      <TaskFormDialog
        open={editing !== null}
        onOpenChange={(open) => !open && setEditing(null)}
        groupId={groupId}
        members={board.members}
        task={editing ?? undefined}
        onSubmit={(draft) => (editing ? update(editing, draft) : Promise.resolve())}
      />
      <ConfirmDialog
        open={deleting !== null}
        onOpenChange={(open) => !open && setDeleting(null)}
        title="Xoá Task?"
        description={`"${deleting?.title ?? ''}" và lịch sử của nó sẽ bị xoá và không được tính vào đóng góp. Không thể hoàn tác.`}
        confirmLabel="Xoá Task"
        destructive
        onConfirm={() => deleting && void remove(deleting)}
      />
      <ReturnTaskDialog
        taskTitle={returning?.title ?? null}
        busy={busyTaskId !== null && busyTaskId === returning?.id}
        onOpenChange={(open) => !open && setReturning(null)}
        onSubmit={(reason) => returning && void move(returning, 'return', reason)}
      />
      <TaskFormDialog
        open={creating}
        onOpenChange={setCreating}
        groupId={groupId}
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
