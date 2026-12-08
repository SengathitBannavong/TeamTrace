import { useEffect, useState } from 'react';
import { useParams } from 'react-router';
import { ApiError } from '@/api/client';
import { taskApi, type GroupDetail, type Task, type TaskStatus } from '@/api/tasks';
import { Button } from '@/components/ui/button';
import { TaskFormSheet } from './TaskFormSheet';

const COLUMNS: { status: TaskStatus; label: string }[] = [
  { status: 'TODO', label: 'To Do' },
  { status: 'IN_PROGRESS', label: 'In Progress' },
  { status: 'IN_REVIEW', label: 'In Review' },
  { status: 'DONE', label: 'Done' },
];

type TaskBoardViewProps = {
  group: GroupDetail;
  tasks: Task[];
  onTaskCreated: (task: Task) => void;
  successMessage: string | null;
};

export function TaskBoardView({
  group,
  tasks,
  onTaskCreated,
  successMessage,
}: TaskBoardViewProps) {
  const [formOpen, setFormOpen] = useState(false);
  const canCreate = group.currentUserIsLeader && group.project.status === 'ACTIVE';

  function handleCreated(task: Task) {
    setFormOpen(false);
    onTaskCreated(task);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-muted-foreground">{group.project.name}</p>
          <h1 className="text-2xl font-semibold">{group.name} · Bảng nhiệm vụ</h1>
          <p className="text-sm text-muted-foreground">
            Thời gian dự án: {group.project.startDate.slice(0, 10)} đến{' '}
            {group.project.endDate.slice(0, 10)}
          </p>
        </div>
        {canCreate && (
          <Button type="button" onClick={() => setFormOpen(true)}>
            Tạo nhiệm vụ
          </Button>
        )}
      </div>

      {successMessage && (
        <p role="status" className="rounded-md bg-success-bg px-3 py-2 text-sm text-success-fg">
          {successMessage}
        </p>
      )}

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {COLUMNS.map((col) => {
          const items = tasks.filter((t) => t.status === col.status);
          return (
            <section
              key={col.status}
              aria-label={col.label}
              className="flex flex-col gap-3 rounded-lg border bg-card p-4"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">{col.label}</h2>
                <span className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                  {items.length}
                </span>
              </div>
              {items.length === 0 ? (
                <p className="text-xs text-muted-foreground">Chưa có nhiệm vụ.</p>
              ) : (
                <ul className="space-y-2">
                  {items.map((task) => (
                    <li key={task.id} className="space-y-1.5 rounded-md border bg-background p-3">
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-sm font-medium">{task.title}</span>
                        <span className="shrink-0 rounded bg-accent px-1.5 py-0.5 text-xs font-medium text-accent-foreground">
                          {task.complexityPoints} điểm
                        </span>
                      </div>
                      {task.description && (
                        <p className="line-clamp-2 text-xs text-muted-foreground">
                          {task.description}
                        </p>
                      )}
                      <div className="flex flex-wrap items-center justify-between gap-1 text-xs text-muted-foreground">
                        <span>{task.assigneeName}</span>
                        <span>Hạn: {task.deadline.slice(0, 10)}</span>
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      {formOpen && (
        <TaskFormSheet
          groupId={group.id}
          project={group.project}
          members={group.members}
          onClose={() => setFormOpen(false)}
          onCreated={handleCreated}
        />
      )}
    </div>
  );
}

export function TaskBoardPage() {
  const { groupId } = useParams<{ groupId: string }>();
  const [group, setGroup] = useState<GroupDetail | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!groupId) return;
    let active = true;
    Promise.all([taskApi.getGroup(groupId), taskApi.listTasks(groupId)])
      .then(([groupRes, tasksRes]) => {
        if (!active) return;
        setGroup(groupRes.group);
        setTasks(tasksRes.tasks);
        setError(null);
      })
      .catch((err) => {
        if (!active) return;
        if (err instanceof ApiError && err.code === 'FORBIDDEN') {
          setError('Bạn không có quyền xem bảng nhiệm vụ của nhóm này.');
        } else if (err instanceof ApiError && err.code === 'NOT_FOUND') {
          setError('Không tìm thấy nhóm.');
        } else {
          setError('Không thể tải bảng nhiệm vụ. Vui lòng thử lại.');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [groupId]);

  function handleTaskCreated(created: Task) {
    setTasks((prev) => [created, ...prev]);
    setSuccessMessage(`Đã tạo nhiệm vụ "${created.title}" trong cột To Do.`);
  }

  if (loading) return <p className="text-sm text-muted-foreground">Đang tải bảng nhiệm vụ…</p>;
  if (error) {
    return (
      <p role="alert" className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger-fg">
        {error}
      </p>
    );
  }
  if (!group) return null;

  return (
    <TaskBoardView
      group={group}
      tasks={tasks}
      onTaskCreated={handleTaskCreated}
      successMessage={successMessage}
    />
  );
}
