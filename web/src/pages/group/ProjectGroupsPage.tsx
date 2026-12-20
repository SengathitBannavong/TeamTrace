import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router';
import { toast } from 'sonner';
import {
  groupApi,
  type GroupMember,
  type JoinRequestListItem,
  type ProjectGroup,
} from '@/api/groups';
import { projectApi, type StudentProject } from '@/api/projects';
import { useAuth } from '@/auth/AuthContext';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Toaster } from '@/components/ui/sonner';
import { canLeave, explainGroupError, findMyGroup, pendingRequests } from '@/lib/group';

type GroupsLoad =
  | { state: 'loading' }
  | { state: 'ready'; groups: ProjectGroup[] }
  | { state: 'error'; message: string };

export function ProjectGroupsPage() {
  const { projectId = '' } = useParams();
  const { user } = useAuth();
  const userId = user?.id ?? '';
  const [project, setProject] = useState<StudentProject | null>(null);
  const [load, setLoad] = useState<GroupsLoad>({ state: 'loading' });
  // The Group list may be unavailable, so a Group the Student just created is remembered locally.
  const [created, setCreated] = useState<ProjectGroup | null>(null);
  const [left, setLeft] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [myRequests, setMyRequests] = useState<Record<string, string>>({});
  const [requests, setRequests] = useState<JoinRequestListItem[]>([]);
  const [leaving, setLeaving] = useState(false);
  const [renameTo, setRenameTo] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [newLeader, setNewLeader] = useState<GroupMember | null>(null);

  const refresh = useCallback(
    () =>
      groupApi
        .list(projectId)
        .then((result) => setLoad({ state: 'ready', groups: result.groups }))
        .catch((err: unknown) => setLoad({ state: 'error', message: explainGroupError(err) })),
    [projectId],
  );

  useEffect(() => {
    void refresh();
    void projectApi
      .listMine()
      .then(({ projects }) => setProject(projects.find((p) => p.id === projectId) ?? null))
      .catch(() => undefined);
  }, [refresh, projectId]);

  const groups = load.state === 'ready' ? load.groups : [];
  const mine = left ? undefined : (findMyGroup(groups, userId) ?? created ?? undefined);
  const isLeader = mine?.leaderId === userId;
  const mineId = mine?.id;
  const locked = project?.groupingLocked ?? false;
  const closed = project?.status === 'CLOSED';

  useEffect(() => {
    if (!mineId || !isLeader) return;
    let active = true;
    void groupApi
      .listRequests(mineId)
      .then(({ items }) => active && setRequests(pendingRequests(items)))
      .catch((err: unknown) => active && toast.error(explainGroupError(err)));
    return () => {
      active = false;
    };
  }, [mineId, isLeader]);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (err) {
      toast.error(explainGroupError(err));
    } finally {
      setBusy(false);
    }
  }

  function onCreate(e: FormEvent) {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      toast.error('Vui lòng nhập tên Group.');
      return;
    }
    void run(async () => {
      const { group } = await groupApi.create(projectId, trimmed);
      setCreated({
        id: group.id,
        name: group.name,
        leaderId: group.leaderId,
        members: [{ userId, name: user?.name ?? '', isLeader: true }],
      });
      setLeft(false);
      setName('');
      toast.success(`Đã tạo Group “${group.name}”. Bạn là Group Leader.`);
      await refresh();
    });
  }

  const requestJoin = (group: ProjectGroup) =>
    run(async () => {
      const request = await groupApi.requestJoin(group.id);
      setMyRequests((current) => ({ ...current, [group.id]: request.id }));
      toast.success(`Đã gửi yêu cầu tham gia “${group.name}”.`);
    });

  const cancelRequest = (group: ProjectGroup) =>
    run(async () => {
      await groupApi.cancelRequest(myRequests[group.id]);
      setMyRequests(({ [group.id]: _removed, ...rest }) => rest);
      toast.success('Đã huỷ yêu cầu tham gia.');
    });

  const decide = (request: JoinRequestListItem, approve: boolean) =>
    run(async () => {
      await (approve ? groupApi.approve(request.id) : groupApi.reject(request.id));
      setRequests((current) => current.filter((item) => item.id !== request.id));
      toast.success(approve ? 'Đã chấp nhận yêu cầu.' : 'Đã từ chối yêu cầu.');
      if (approve) await refresh();
    });

  const leave = () =>
    run(async () => {
      if (!mine) return;
      await projectApi.leaveGroup(mine.id);
      setLeft(true);
      setCreated(null);
      toast.success('Bạn đã rời Group.');
      await refresh();
    });

  function onRename(e: FormEvent) {
    e.preventDefault();
    const trimmed = renameTo?.trim();
    if (!mine || !trimmed) {
      toast.error('Vui lòng nhập tên Group.');
      return;
    }
    void run(async () => {
      await groupApi.rename(mine.id, trimmed);
      setCreated(null);
      setRenameTo(null);
      toast.success('Đã đổi tên Group.');
      await refresh();
    });
  }

  const deleteGroup = () =>
    run(async () => {
      if (!mine) return;
      await groupApi.delete(mine.id);
      setLeft(true);
      setCreated(null);
      toast.success('Đã xoá Group.');
      await refresh();
    });

  const transferLeader = (member: GroupMember) =>
    run(async () => {
      if (!mine) return;
      await groupApi.transferLeader(mine.id, member.userId);
      setCreated(null);
      toast.success(`${member.name} là Group Leader mới.`);
      await refresh();
    });

  return (
    <div className="space-y-6">
      <Toaster />
      <header className="space-y-1">
        <Link to="/student/groups" className="text-sm text-primary hover:underline">
          ← Project &amp; Group
        </Link>
        <h1 className="text-xl font-semibold">{project?.name ?? 'Project'}</h1>
        {locked && (
          <p className="text-sm text-muted-foreground">
            Giảng viên đã khoá chia Group: không thể tạo, tham gia hoặc rời Group.
          </p>
        )}
        {closed && <p className="text-sm text-muted-foreground">Project đã đóng.</p>}
      </header>

      {mine && (
        <section className="space-y-3 rounded-lg border bg-card p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-xs text-muted-foreground">Group của tôi</div>
              <h2 className="font-semibold">{mine.name}</h2>
              <p className="text-xs text-muted-foreground">
                {isLeader ? 'Bạn là Group Leader' : 'Bạn là thành viên'}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" size="sm">
                <Link to={`/groups/${mine.id}/tasks`}>Bảng Task</Link>
              </Button>
              <Button asChild variant="outline" size="sm">
                <Link to={`/groups/${mine.id}/repository`}>Repository</Link>
              </Button>
              {isLeader && !closed && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => setRenameTo(mine.name)}
                >
                  Đổi tên
                </Button>
              )}
              {isLeader && !closed && !locked && mine.members.length === 1 && (
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={busy}
                  onClick={() => setDeleting(true)}
                >
                  Xoá Group
                </Button>
              )}
              {!isLeader && !locked && (
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={busy}
                  onClick={() => setLeaving(true)}
                >
                  Rời Group
                </Button>
              )}
            </div>
          </div>
          {renameTo !== null && (
            <form className="flex flex-col gap-2 sm:flex-row" onSubmit={onRename}>
              <Input
                value={renameTo}
                maxLength={100}
                autoFocus
                onChange={(e) => setRenameTo(e.target.value)}
                aria-label="Tên Group mới"
              />
              <Button type="submit" disabled={busy}>
                Lưu tên
              </Button>
              <Button type="button" variant="outline" onClick={() => setRenameTo(null)}>
                Huỷ
              </Button>
            </form>
          )}
          {mine.members.length > 0 && (
            <MemberList
              members={mine.members}
              disabled={busy}
              onMakeLeader={isLeader && !closed ? setNewLeader : undefined}
            />
          )}
        </section>
      )}

      {isLeader && mine && (
        <section className="space-y-3 rounded-lg border bg-card p-4">
          <h2 className="font-semibold">Yêu cầu tham gia Group</h2>
          {requests.length === 0 ? (
            <p className="text-sm text-muted-foreground">Chưa có yêu cầu nào đang chờ.</p>
          ) : (
            <ul className="space-y-2">
              {requests.map((request) => (
                <li
                  key={request.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3"
                >
                  <span className="text-sm">{request.userName}</span>
                  <span className="flex gap-2">
                    <Button size="sm" disabled={busy} onClick={() => void decide(request, true)}>
                      Chấp nhận
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy}
                      onClick={() => void decide(request, false)}
                    >
                      Từ chối
                    </Button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {!mine && !locked && !closed && (
        <section className="space-y-3 rounded-lg border bg-card p-4">
          <h2 className="font-semibold">Tạo Group mới</h2>
          <form className="flex flex-col gap-2 sm:flex-row" onSubmit={onCreate}>
            <Input
              value={name}
              maxLength={100}
              onChange={(e) => setName(e.target.value)}
              placeholder="Tên Group"
              aria-label="Tên Group"
            />
            <Button type="submit" disabled={busy}>
              Tạo Group
            </Button>
          </form>
        </section>
      )}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Các Group trong Project</h2>
        {load.state === 'loading' ? (
          <p className="text-sm">Đang tải…</p>
        ) : load.state === 'error' ? (
          <p role="alert" className="text-sm text-danger-fg">
            {load.message}
          </p>
        ) : groups.length === 0 ? (
          <EmptyState title="Project chưa có Group nào" description="Hãy tạo Group đầu tiên." />
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2">
            {groups.map((group) => {
              const requestId = myRequests[group.id];
              return (
                <li key={group.id} className="space-y-2 rounded-lg border bg-card p-4">
                  <h3 className="font-semibold">{group.name}</h3>
                  <MemberList members={group.members} />
                  {!mine && !locked && !closed && (
                    <div>
                      {requestId ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => void cancelRequest(group)}
                        >
                          Huỷ yêu cầu
                        </Button>
                      ) : (
                        <Button size="sm" disabled={busy} onClick={() => void requestJoin(group)}>
                          Xin tham gia
                        </Button>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <ConfirmDialog
        open={leaving && !!mine && canLeave(mine, userId, locked)}
        onOpenChange={setLeaving}
        title="Rời Group?"
        description="Task đang giao cho bạn có thể bị ảnh hưởng. Bạn cần gửi yêu cầu mới để quay lại."
        confirmLabel="Rời Group"
        destructive
        onConfirm={() => void leave()}
      />
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title="Xoá Group?"
        description="Mọi Task, liên kết repository và lịch sử của Group sẽ bị xoá và không thể khôi phục."
        confirmLabel="Xoá Group"
        destructive
        onConfirm={() => void deleteGroup()}
      />
      <ConfirmDialog
        open={newLeader !== null}
        onOpenChange={(open) => !open && setNewLeader(null)}
        title="Chuyển Group Leader?"
        description={`${newLeader?.name ?? ''} sẽ giao Task và duyệt yêu cầu thay bạn. Chỉ Group Leader mới có thể chuyển lại.`}
        confirmLabel="Chuyển"
        onConfirm={() => newLeader && void transferLeader(newLeader)}
      />
    </div>
  );
}

function MemberList({
  members,
  disabled,
  onMakeLeader,
}: {
  members: GroupMember[];
  disabled?: boolean;
  onMakeLeader?: (member: GroupMember) => void;
}) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
      {members.map((member) => (
        <li key={member.userId}>
          {member.name}
          {member.isLeader && (
            <span className="ml-1 text-xs text-muted-foreground">(Group Leader)</span>
          )}
          {onMakeLeader && !member.isLeader && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onMakeLeader(member)}
              className="ml-1 text-xs text-primary hover:underline"
              aria-label={`Chuyển Group Leader cho ${member.name}`}
            >
              Chuyển Leader
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}
