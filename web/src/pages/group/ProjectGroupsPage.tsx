import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { TriangleAlert } from 'lucide-react';
import { useParams } from 'react-router';
import { toast } from 'sonner';
import {
  groupApi,
  type GroupMember,
  type JoinRequestListItem,
  type ProjectGroup,
} from '@/api/groups';
import { projectApi } from '@/api/projects';
import { useAuth } from '@/auth/AuthContext';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { DetailHeader } from '@/components/DetailHeader';
import { EmptyState } from '@/components/EmptyState';
import { GroupInfo, GroupInfoDialog } from '@/components/GroupInfo';
import { Avatar } from '@/components/TaskCard';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { canLeave, explainGroupError, findMyGroup, pendingRequests } from '@/lib/group';
import { useStudentProject } from '@/pages/student/StudentProjectLayout';
import { cn } from 'cn';

type GroupsLoad =
  | { state: 'loading' }
  | { state: 'ready'; groups: ProjectGroup[] }
  | { state: 'error'; message: string };

export function ProjectGroupsPage() {
  const { projectId = '' } = useParams();
  const { user } = useAuth();
  const userId = user?.id ?? '';
  const { project, reloadProject } = useStudentProject();
  const [load, setLoad] = useState<GroupsLoad>({ state: 'loading' });
  // The Group list may be unavailable, so a Group the Student just created is remembered locally.
  const [created, setCreated] = useState<ProjectGroup | null>(null);
  const [left, setLeft] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [requests, setRequests] = useState<JoinRequestListItem[]>([]);
  const [leaving, setLeaving] = useState(false);
  const [editing, setEditing] = useState(false);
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
  }, [refresh]);

  const groups = load.state === 'ready' ? load.groups : [];
  const mine = left ? undefined : (findMyGroup(groups, userId) ?? created ?? undefined);
  const isLeader = mine?.leaderId === userId;
  const mineId = mine?.id;
  const others = groups.filter((g) => g.id !== mineId);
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
      await Promise.all([refresh(), reloadProject()]);
    });
  }

  const requestJoin = (group: ProjectGroup) =>
    run(async () => {
      await groupApi.requestJoin(group.id);
      toast.success(`Đã gửi yêu cầu tham gia “${group.name}”.`);
      await refresh();
    });

  const cancelRequest = (requestId: string) =>
    run(async () => {
      await groupApi.cancelRequest(requestId);
      toast.success('Đã huỷ yêu cầu tham gia.');
      await refresh();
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
      await Promise.all([refresh(), reloadProject()]);
    });

  const deleteGroup = () =>
    run(async () => {
      if (!mine) return;
      await groupApi.delete(mine.id);
      setLeft(true);
      setCreated(null);
      toast.success('Đã xoá Group.');
      await Promise.all([refresh(), reloadProject()]);
    });

  const transferLeader = (member: GroupMember) =>
    run(async () => {
      if (!mine) return;
      await groupApi.transferLeader(mine.id, member.userId);
      setCreated(null);
      toast.success(`${member.name} là Group Leader mới.`);
      await Promise.all([refresh(), reloadProject()]);
    });

  const waiting = groups.find((group) => group.myRequestId);

  const canJoin = !mine && !locked && !closed;

  return (
    <div className="space-y-6">
      {load.state === 'ready' && project && !mine && !closed && (
        <Alert role="status" className="border-warning-border bg-warning-bg text-warning-fg">
          <TriangleAlert />
          <AlertTitle>Bạn chưa có Group</AlertTitle>
          <AlertDescription className="text-foreground">
            {locked
              ? 'Giảng viên đã khoá chia Group nên bạn không thể tự vào. Hãy liên hệ Giảng viên để được thêm vào một Group.'
              : waiting
                ? `Đã gửi yêu cầu tham gia “${waiting.name}”. Hãy chờ Group Leader chấp nhận.`
                : others.length > 0
                  ? 'Hãy tạo Group mới hoặc xin tham gia một Group bên dưới.'
                  : 'Hãy tạo Group đầu tiên của Project.'}
          </AlertDescription>
        </Alert>
      )}
      {mine && (
        <DetailHeader
          as="h2"
          title={
            <span className="flex flex-wrap items-center gap-2">
              {mine.name}
              <Badge className="bg-info-bg text-info-fg">Group của tôi</Badge>
            </span>
          }
          actions={
            <>
              {isLeader && !closed && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => setEditing(true)}
                >
                  Sửa thông tin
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
              {!isLeader && !closed && !locked && (
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={busy}
                  onClick={() => setLeaving(true)}
                >
                  Rời Group
                </Button>
              )}
            </>
          }
          facts={[
            { label: 'Vai trò của bạn', value: isLeader ? 'Group Leader' : 'Thành viên' },
            {
              label: 'Số thành viên',
              value: `${mine.members.length}${project ? `/${project.maxGroupSize}` : ''} Student`,
            },
          ]}
          footer={
            mine.members.length > 0 && (
              <ul aria-label="Thành viên" className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {mine.members.map((member) => (
                  <li
                    key={member.userId}
                    className="flex min-w-0 items-center gap-3 rounded-lg border p-3 text-sm"
                  >
                    <Avatar name={member.name} />
                    <div className="min-w-0">
                      <p className="truncate font-medium">
                        {member.name}
                        {member.userId === userId && (
                          <span className="font-normal text-muted-foreground"> (bạn)</span>
                        )}
                      </p>
                      {member.isLeader ? (
                        <p className="text-xs text-muted-foreground">Group Leader</p>
                      ) : isLeader && !closed ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => setNewLeader(member)}
                          className="text-xs text-primary hover:underline"
                          aria-label={`Chuyển Group Leader cho ${member.name}`}
                        >
                          Chuyển Leader
                        </button>
                      ) : (
                        <p className="text-xs text-muted-foreground">Thành viên</p>
                      )}
                    </div>
                  </li>
                ))}
              </ul>
            )
          }
        >
          <GroupInfo group={mine} />
        </DetailHeader>
      )}

      {isLeader && mine && (requests.length > 0 || (!locked && !closed)) && (
        <section className="space-y-3 rounded-xl border bg-card p-4">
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
        <section className="space-y-3 rounded-xl border bg-card p-4">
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
        <h2 className="text-lg font-semibold">
          {mine ? 'Các Group khác' : 'Các Group trong Project'}
        </h2>
        {load.state === 'loading' ? (
          <p className="text-sm">Đang tải…</p>
        ) : load.state === 'error' ? (
          <p role="alert" className="text-sm text-danger-fg">
            {load.message}
          </p>
        ) : others.length === 0 ? (
          mine ? (
            <EmptyState title="Chưa có Group nào khác" />
          ) : (
            <EmptyState title="Project chưa có Group nào" description="Hãy tạo Group đầu tiên." />
          )
        ) : (
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {/* Subgrid: header, members and button line up across the cards of a row. */}
            {others.map((group) => {
              const requestId = group.myRequestId;
              return (
                <li
                  key={group.id}
                  className={cn(
                    'grid grid-rows-subgrid gap-0 rounded-xl border bg-card',
                    canJoin ? 'row-span-3' : 'row-span-2',
                  )}
                >
                  <div className="space-y-2 p-4">
                    <div className="flex items-baseline justify-between gap-3">
                      <h3 className="min-w-0 font-semibold wrap-anywhere">{group.name}</h3>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {group.members.length}
                        {project && `/${project.maxGroupSize}`} Student
                      </span>
                    </div>
                    {group.topic || group.description || group.documentUrl ? (
                      <GroupInfo group={group} short />
                    ) : (
                      <p className="text-sm text-muted-foreground">Chưa có đề tài.</p>
                    )}
                  </div>
                  <MemberList members={group.members} />
                  {canJoin && (
                    <div className="border-t px-4 py-3">
                      {requestId ? (
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => void cancelRequest(requestId)}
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

      {editing && mine && (
        <GroupInfoDialog
          group={mine}
          onClose={() => setEditing(false)}
          onSaved={() => {
            setCreated(null);
            void refresh();
          }}
        />
      )}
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

function MemberList({ members }: { members: GroupMember[] }) {
  return (
    <ul className="grid grid-cols-2 content-start gap-x-3 gap-y-2 border-t px-4 py-3 text-sm">
      {members.map((member) => (
        <li
          key={member.userId}
          className={cn(
            'flex min-w-0 items-center gap-2',
            member.isLeader && 'order-first col-span-2',
          )}
        >
          <Avatar name={member.name} />
          <span className="min-w-0 truncate">{member.name}</span>
          {member.isLeader && <Badge variant="secondary">Leader</Badge>}
        </li>
      ))}
    </ul>
  );
}
