import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Lock, LockOpen, Plus } from 'lucide-react';
import { toast } from 'sonner';
import { groupApi, type GroupMember, type ProjectGroup, type UngroupedStudent } from '@/api/groups';
import { projectApi } from '@/api/projects';
import { ActionMenu } from '@/components/ActionMenu';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { GroupInfo, GroupInfoDialog } from '@/components/GroupInfo';
import { StudentName } from '@/components/StudentName';
import { Badge } from '@/components/ui/badge';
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
import { groupingErrorMessage, matchesStudent, moveTargets, projectStudents } from '@/lib/grouping';
import { GroupMembersDialog } from './GroupMembersDialog';
import { useProject } from './InstructorProjectLayout';

type MoveTarget = { userId: string; name: string; fromGroupId: string };

export function InstructorGroupingPage() {
  const { project, closed, updateProject } = useProject();
  const projectId = project.id;
  const groupPath = (groupId: string) => `/instructor/projects/${projectId}/groups/${groupId}`;
  const studentPath = (groupId: string, memberId?: string) =>
    memberId && `${groupPath(groupId)}/members/${memberId}`;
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
  const [view, setView] = useState<'groups' | 'students'>('groups');
  const [query, setQuery] = useState('');
  // 'new' creates a Group; a Group adds Students to it.
  const [editing, setEditing] = useState<ProjectGroup | 'new' | null>(null);
  const [describing, setDescribing] = useState<ProjectGroup | null>(null);
  const smallGroups = groups.filter((g) => g.members.length < project.minGroupSize).length;
  const students = projectStudents(groups, ungrouped);
  const shownStudents = students.filter((s) => matchesStudent(s, query));

  useEffect(() => {
    let active = true;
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
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [projectId, reloadKey]);

  async function toggleLock() {
    setBusy(true);
    try {
      const { groupingLocked } = await projectApi.setGroupingLock(
        project.id,
        !project.groupingLocked,
      );
      updateProject({ groupingLocked });
      toast.success(groupingLocked ? 'Đã khoá phân nhóm.' : 'Đã mở khoá phân nhóm.');
    } catch (err) {
      toast.error(groupingErrorMessage(err, 'Không thể đổi trạng thái khoá phân nhóm.'));
    } finally {
      setBusy(false);
    }
  }

  async function moveStudent() {
    if (!moving || !targetGroupId) return;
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
    <div className="space-y-4">
      {loading ? (
        <p className="text-sm text-muted-foreground">Đang tải Group…</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border bg-card px-4 py-3">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm">
              {project.groupingLocked ? (
                <Badge variant="secondary">
                  <Lock /> Đã khoá
                </Badge>
              ) : (
                <Badge className="bg-info-bg text-info-fg">
                  <LockOpen /> Đang mở
                </Badge>
              )}
              <span className="text-muted-foreground">
                {project.groupingLocked
                  ? `Student không thể tự tạo, vào hoặc rời Group.${closed ? '' : ' Bạn vẫn chuyển được.'}`
                  : 'Student có thể tự tạo, vào hoặc rời Group.'}
              </span>
            </div>
            {!closed && (
              <Button
                size="sm"
                variant={project.groupingLocked ? 'outline' : 'primary'}
                disabled={busy}
                onClick={() => setConfirmLock(true)}
              >
                {project.groupingLocked ? 'Mở khoá phân nhóm' : 'Khoá phân nhóm'}
              </Button>
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex gap-1 rounded-lg bg-muted p-1" role="group" aria-label="Cách xem">
              {(
                [
                  ['groups', `Group (${groups.length})`],
                  ['students', `Student (${students.length})`],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={view === key}
                  className={`rounded-md px-3 py-1 text-sm ${
                    view === key ? 'bg-card font-medium shadow-sm' : 'text-muted-foreground'
                  }`}
                  onClick={() => setView(key)}
                >
                  {label}
                </button>
              ))}
            </div>
            {!closed && (
              <Button size="sm" disabled={students.length === 0} onClick={() => setEditing('new')}>
                <Plus /> Tạo Group
              </Button>
            )}
          </div>

          {view === 'students' && (
            <section className="space-y-3 rounded-xl border bg-card p-4">
              {!closed && project.joinCode && (
                <p className="text-sm text-muted-foreground">
                  Student vào Project bằng Join Code{' '}
                  <strong className="font-mono text-foreground">{project.joinCode}</strong>, sau đó
                  xuất hiện ở đây.
                </p>
              )}
              <Input
                type="search"
                className="sm:w-72"
                aria-label="Tìm Student"
                placeholder="Tìm theo tên hoặc MSSV"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              {shownStudents.length === 0 ? (
                <p className="text-sm text-muted-foreground">Không có Student phù hợp.</p>
              ) : (
                <ul className="divide-y">
                  {shownStudents.map((student) => (
                    <li
                      key={student.userId}
                      className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2 text-sm"
                    >
                      <span className="min-w-0 flex-1 basis-40 truncate">
                        <StudentName
                          name={student.name}
                          code={student.studentCode}
                          to={
                            student.group
                              ? studentPath(student.group.id, student.memberId)
                              : undefined
                          }
                        />
                      </span>
                      <span className="flex items-center gap-2 sm:w-56">
                        {student.group ? (
                          <Link
                            to={groupPath(student.group.id)}
                            className="truncate hover:text-primary hover:underline"
                          >
                            {student.group.name}
                          </Link>
                        ) : (
                          <Badge className="bg-warning-bg text-warning-fg">Chưa có Group</Badge>
                        )}
                        {student.isLeader && <Badge variant="secondary">Leader</Badge>}
                      </span>
                      {!closed && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="w-32"
                          disabled={
                            busy || moveTargets(groups, student.group?.id ?? '').length === 0
                          }
                          onClick={() => openMove(student, student.group?.id ?? '')}
                        >
                          {student.group ? 'Chuyển nhóm' : 'Thêm vào Group'}
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          )}

          {view === 'groups' && !closed && ungrouped.length > 0 && (
            <section className="rounded-xl border border-warning-border bg-card p-4">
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
                    <span className="min-w-0 truncate">
                      <StudentName name={student.name} code={student.studentCode} />
                    </span>
                    {groups.length > 0 && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={busy}
                        onClick={() => openMove(student, '')}
                      >
                        Thêm vào Group
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          {view === 'groups' &&
            (groups.length === 0 ? (
              <EmptyState
                title="Project chưa có Group nào."
                description={
                  closed ? undefined : 'Bấm “Tạo Group” để chọn Student và Group Leader.'
                }
              />
            ) : (
              <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
                {groups.map((group) => (
                  <section key={group.id} className="rounded-xl border bg-card p-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <h2 className="font-semibold wrap-anywhere">
                        <Link
                          to={groupPath(group.id)}
                          className="hover:text-primary hover:underline"
                        >
                          {group.name}
                        </Link>
                      </h2>
                      <span className="text-sm text-muted-foreground">
                        {group.members.length}/{project.maxGroupSize} Student
                        {!closed && (
                          <button
                            type="button"
                            className="ml-3 text-primary hover:underline"
                            aria-label={`Sửa thông tin ${group.name}`}
                            onClick={() => setDescribing(group)}
                          >
                            Sửa
                          </button>
                        )}
                      </span>
                    </div>
                    <GroupInfo group={group} />
                    {group.members.length < project.minGroupSize && (
                      <p className="text-sm text-danger-fg">
                        Dưới mức tối thiểu {project.minGroupSize} thành viên
                      </p>
                    )}
                    {group.members.length === 0 ? (
                      <p className="mt-2 text-sm text-muted-foreground">Group chưa có Student.</p>
                    ) : (
                      <ul className="mt-2">
                        {group.members.map((student) => (
                          <li
                            key={student.userId}
                            className="-mx-2 flex items-center justify-between gap-2 rounded-md px-2 py-1 text-sm hover:bg-muted"
                          >
                            <span className="flex min-w-0 items-center gap-2">
                              <span className="truncate">
                                <StudentName
                                  name={student.name}
                                  code={student.studentCode}
                                  to={studentPath(group.id, student.memberId)}
                                />
                              </span>
                              {student.isLeader && <Badge variant="secondary">Leader</Badge>}
                            </span>
                            {!closed && (
                              <span className="flex shrink-0 items-center">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  className="text-primary"
                                  disabled={busy || groups.length < 2}
                                  onClick={() => openMove(student, group.id)}
                                >
                                  Chuyển nhóm
                                </Button>
                                <ActionMenu
                                  label={`Thao tác khác với ${student.name}`}
                                  disabled={busy}
                                  actions={[
                                    ...(student.isLeader
                                      ? []
                                      : [
                                          {
                                            label: 'Đặt làm Leader',
                                            onSelect: () =>
                                              setNewLeader({ ...student, groupId: group.id }),
                                          },
                                        ]),
                                    {
                                      label: 'Gỡ khỏi Group',
                                      destructive: true,
                                      onSelect: () => setRemoving(student),
                                    },
                                  ]}
                                />
                              </span>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                    {!closed && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="mt-3 w-full"
                        disabled={busy}
                        onClick={() => setEditing(group)}
                      >
                        <Plus /> Thêm Student
                      </Button>
                    )}
                  </section>
                ))}
              </div>
            ))}
        </>
      )}

      {describing && (
        <GroupInfoDialog
          group={describing}
          onClose={() => setDescribing(null)}
          onSaved={() => setReloadKey((key) => key + 1)}
        />
      )}
      {editing && (
        <GroupMembersDialog
          project={project}
          group={editing === 'new' ? null : editing}
          students={students}
          onClose={() => setEditing(null)}
          onChanged={() => setReloadKey((key) => key + 1)}
        />
      )}

      <ConfirmDialog
        open={confirmLock}
        onOpenChange={setConfirmLock}
        title={project.groupingLocked ? 'Mở khoá phân nhóm?' : 'Khoá phân nhóm?'}
        description={
          project.groupingLocked ? (
            'Student sẽ có thể tự tạo, vào và rời Group.'
          ) : (
            <>
              Student sẽ không thể tự tạo, vào hoặc rời Group. Instructor vẫn chuyển được Student.
              {smallGroups > 0 && (
                <span className="mt-2 block rounded-md bg-warning-bg px-3 py-2 text-warning-fg">
                  Còn {smallGroups} Group dưới mức tối thiểu {project.minGroupSize} Student. Bạn vẫn
                  có thể khoá và điều chỉnh sau.
                </span>
              )}
            </>
          )
        }
        confirmLabel={project.groupingLocked ? 'Mở khoá' : 'Khoá'}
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
                  {g.name} ({g.members.length}/{project.maxGroupSize} Student)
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
