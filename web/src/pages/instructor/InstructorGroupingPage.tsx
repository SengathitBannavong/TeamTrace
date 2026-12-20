import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { groupApi, type GroupMember, type ProjectGroup, type UngroupedStudent } from '@/api/groups';
import { projectApi, type StudentProject } from '@/api/projects';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Toaster } from '@/components/ui/sonner';
import { groupingErrorMessage, moveTargets } from '@/lib/grouping';

type MoveTarget = { userId: string; name: string; fromGroupId: string };

export function InstructorGroupingPage() {
  const [projects, setProjects] = useState<StudentProject[]>([]);
  const [projectId, setProjectId] = useState('');
  const [groups, setGroups] = useState<ProjectGroup[]>([]);
  const [ungrouped, setUngrouped] = useState<UngroupedStudent[]>([]);
  const [loading, setLoading] = useState(true);
  const [reloadKey, setReloadKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [confirmLock, setConfirmLock] = useState(false);
  const [moving, setMoving] = useState<MoveTarget | null>(null);
  const [removing, setRemoving] = useState<GroupMember | null>(null);
  const [newLeader, setNewLeader] = useState<(GroupMember & { groupId: string }) | null>(null);
  const [targetGroupId, setTargetGroupId] = useState('');

  const project = projects.find((p) => p.id === projectId);

  useEffect(() => {
    let active = true;
    void projectApi
      .listMine()
      .then(({ projects: listed }) => {
        if (!active) return;
        setProjects(listed);
        setProjectId(listed[0]?.id ?? '');
      })
      .catch((err: unknown) => toast.error(groupingErrorMessage(err, 'Không thể tải Project.')))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    if (!projectId) return;
    void groupApi
      .list(projectId)
      .then(({ groups: listed, ungrouped: free = [] }) => {
        if (!active) return;
        setGroups(listed);
        setUngrouped(free);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setGroups([]);
        setUngrouped([]);
        toast.error(groupingErrorMessage(err, 'Không thể tải danh sách Group.'));
      });
    return () => {
      active = false;
    };
  }, [projectId, reloadKey]);

  async function toggleLock() {
    if (!project) return;
    setBusy(true);
    try {
      const { groupingLocked } = await projectApi.setGroupingLock(
        project.id,
        !project.groupingLocked,
      );
      setProjects((prev) => prev.map((p) => (p.id === project.id ? { ...p, groupingLocked } : p)));
      toast.success(groupingLocked ? 'Đã khoá phân nhóm.' : 'Đã mở khoá phân nhóm.');
    } catch (err) {
      toast.error(groupingErrorMessage(err, 'Không thể đổi trạng thái khoá phân nhóm.'));
    } finally {
      setBusy(false);
    }
  }

  async function moveStudent() {
    if (!moving || !targetGroupId || !project) return;
    setBusy(true);
    try {
      await projectApi.assignStudent(project.id, moving.userId, targetGroupId);
      toast.success(
        moving.fromGroupId
          ? `Đã chuyển ${moving.name} sang Group mới.`
          : `Đã thêm ${moving.name} vào Group.`,
      );
      setMoving(null);
      setReloadKey((key) => key + 1);
    } catch (err) {
      toast.error(groupingErrorMessage(err, 'Không thể chuyển Student.'));
    } finally {
      setBusy(false);
    }
  }

  async function change(action: () => Promise<unknown>, done: string, fallback: string) {
    setBusy(true);
    try {
      await action();
      toast.success(done);
      setReloadKey((key) => key + 1);
    } catch (err) {
      toast.error(groupingErrorMessage(err, fallback));
    } finally {
      setBusy(false);
    }
  }

  function openMove(student: { userId: string; name: string }, fromGroupId: string) {
    const first = moveTargets(groups, fromGroupId)[0];
    setTargetGroupId(first?.id ?? '');
    setMoving({ userId: student.userId, name: student.name, fromGroupId });
  }

  return (
    <div className="space-y-6">
      <Toaster />
      <header>
        <h1 className="text-xl font-semibold">Phân nhóm</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Khoá phân nhóm, thêm Student vào Group và chuyển Student giữa các Group, kể cả khi đã khoá
          hoặc Group đầy.
        </p>
      </header>

      {loading ? (
        <p className="text-sm text-muted-foreground">Đang tải Project…</p>
      ) : projects.length === 0 ? (
        <EmptyState title="Bạn chưa có Project nào." />
      ) : (
        <>
          <div className="space-y-4 rounded-lg border p-4">
            <label className="block space-y-1 text-sm">
              <span>Project</span>
              <select
                className="w-full rounded-md border bg-background px-3 py-2"
                value={projectId}
                onChange={(event) => setProjectId(event.target.value)}
              >
                {projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </label>
            {project && (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-sm">
                  Phân nhóm: <strong>{project.groupingLocked ? 'Đã khoá' : 'Đang mở'}</strong>
                  <span className="block text-muted-foreground">
                    {project.groupingLocked
                      ? 'Student không thể tự tạo, vào hoặc rời Group.'
                      : 'Student có thể tự tạo, vào hoặc rời Group.'}
                  </span>
                </p>
                <Button
                  variant={project.groupingLocked ? 'outline' : 'primary'}
                  disabled={busy}
                  onClick={() => setConfirmLock(true)}
                >
                  {project.groupingLocked ? 'Mở khoá phân nhóm' : 'Khoá phân nhóm'}
                </Button>
              </div>
            )}
          </div>

          {ungrouped.length > 0 && (
            <section className="rounded-lg border p-4">
              <h2 className="font-semibold">
                Student chưa có Group{' '}
                <span className="text-sm font-normal text-muted-foreground">
                  ({ungrouped.length} Student)
                </span>
              </h2>
              <ul className="mt-2 divide-y">
                {ungrouped.map((student) => (
                  <li
                    key={student.userId}
                    className="flex items-center justify-between gap-3 py-2 text-sm"
                  >
                    <span className="min-w-0 truncate">{student.name}</span>
                    <Button
                      variant="outline"
                      size="sm"
                      disabled={busy || groups.length === 0}
                      onClick={() => openMove(student, '')}
                    >
                      Thêm vào Group
                    </Button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {groups.length === 0 ? (
            <EmptyState title="Project chưa có Group nào." />
          ) : (
            <div className="space-y-4">
              {groups.map((group) => (
                <section key={group.id} className="rounded-lg border p-4">
                  <h2 className="font-semibold">
                    {group.name}{' '}
                    <span className="text-sm font-normal text-muted-foreground">
                      ({group.members.length} Student)
                    </span>
                    {project && group.members.length < project.minGroupSize && (
                      <span className="ml-2 text-sm font-normal text-danger-fg">
                        Dưới mức tối thiểu {project.minGroupSize} thành viên
                      </span>
                    )}
                  </h2>
                  {group.members.length === 0 ? (
                    <p className="mt-2 text-sm text-muted-foreground">Group chưa có Student.</p>
                  ) : (
                    <ul className="mt-2 divide-y">
                      {group.members.map((student) => (
                        <li
                          key={student.userId}
                          className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm"
                        >
                          <span className="min-w-0 truncate">
                            {student.name}
                            {student.isLeader && (
                              <span className="ml-2 text-xs text-muted-foreground">
                                Group Leader
                              </span>
                            )}
                          </span>
                          <span className="flex flex-wrap gap-2">
                            {!student.isLeader && (
                              <Button
                                variant="outline"
                                size="sm"
                                disabled={busy}
                                onClick={() => setNewLeader({ ...student, groupId: group.id })}
                              >
                                Đặt làm Leader
                              </Button>
                            )}
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={busy || groups.length < 2}
                              onClick={() => openMove(student, group.id)}
                            >
                              Chuyển nhóm
                            </Button>
                            <Button
                              variant="outline"
                              size="sm"
                              disabled={busy}
                              onClick={() => setRemoving(student)}
                            >
                              Gỡ khỏi Group
                            </Button>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}
            </div>
          )}
        </>
      )}

      <ConfirmDialog
        open={confirmLock}
        onOpenChange={setConfirmLock}
        title={project?.groupingLocked ? 'Mở khoá phân nhóm?' : 'Khoá phân nhóm?'}
        description={
          project?.groupingLocked
            ? 'Student sẽ có thể tự tạo, vào và rời Group.'
            : 'Student sẽ không thể tự tạo, vào hoặc rời Group. Instructor vẫn chuyển được Student.'
        }
        confirmLabel={project?.groupingLocked ? 'Mở khoá' : 'Khoá'}
        onConfirm={() => void toggleLock()}
      />

      <ConfirmDialog
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title="Gỡ Student khỏi Group?"
        description={`${removing?.name ?? ''} vẫn ở trong Project nhưng không còn Group. Lịch sử được giữ lại; Task chưa xong chuyển cho Group Leader.`}
        confirmLabel="Gỡ khỏi Group"
        destructive
        onConfirm={() =>
          removing &&
          void change(
            () => projectApi.removeStudent(projectId, removing.userId),
            `Đã gỡ ${removing.name} khỏi Group.`,
            'Không thể gỡ Student.',
          )
        }
      />
      <ConfirmDialog
        open={newLeader !== null}
        onOpenChange={(open) => !open && setNewLeader(null)}
        title="Đổi Group Leader?"
        description={`${newLeader?.name ?? ''} sẽ là Group Leader mới. Leader hiện tại trở thành thành viên.`}
        confirmLabel="Đặt làm Leader"
        onConfirm={() =>
          newLeader &&
          void change(
            () => groupApi.transferLeader(newLeader.groupId, newLeader.userId),
            `${newLeader.name} là Group Leader mới.`,
            'Không thể đổi Group Leader.',
          )
        }
      />

      <Dialog open={moving !== null} onOpenChange={(open) => !open && setMoving(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{moving?.fromGroupId ? 'Chuyển nhóm' : 'Thêm vào Group'}</DialogTitle>
            <DialogDescription>Chọn Group đích cho {moving?.name}.</DialogDescription>
          </DialogHeader>
          <label className="block space-y-1 text-sm">
            <span>Group đích</span>
            <select
              className="w-full rounded-md border bg-background px-3 py-2"
              value={targetGroupId}
              onChange={(event) => setTargetGroupId(event.target.value)}
            >
              {moveTargets(groups, moving?.fromGroupId ?? '').map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </label>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMoving(null)}>
              Huỷ
            </Button>
            <Button disabled={busy || !targetGroupId} onClick={() => void moveStudent()}>
              {moving?.fromGroupId ? 'Chuyển' : 'Thêm'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
