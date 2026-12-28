import { useCallback, useEffect, useState } from 'react';
import { useLocation, useParams, useSearchParams } from 'react-router';
import { ExternalLink } from 'lucide-react';
import { toast } from 'sonner';
import { cn } from 'cn';
import { ApiError } from '@/api/client';
import { useAuth } from '@/auth/AuthContext';
import {
  githubAccountApi,
  gitApi,
  type CandidateRepository,
  type RepositoryStatus,
} from '@/api/git';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { EmptyState } from '@/components/EmptyState';
import { SyncStatus } from '@/components/SyncStatus';
import { UnattributedCommitsCard } from '@/components/UnattributedCommitsCard';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { GITHUB_MESSAGE } from '@/lib/githubLink';

const POLL_MS = 3000;

// UI-R7: every message says the cause and what to do next.
function explain(err: unknown): string {
  if (!(err instanceof ApiError))
    return 'Không kết nối được máy chủ. Hãy kiểm tra mạng và thử lại.';
  const reason = err.details.reason;
  if (reason === 'APP_NOT_INSTALLED') {
    return 'GitHub App của hệ thống chưa được cài trên repository này. Hãy bấm “Cài GitHub App” để cài rồi thử lại.';
  }
  if (reason === 'NO_REPOSITORY_PERMISSION') return err.message;
  if (reason === 'REPOSITORY_ALREADY_LINKED') {
    return 'Repository này đã được gắn với một nhóm khác trong cùng Project. Hãy chọn repository khác.';
  }
  if (reason === 'PROJECT_CLOSED') {
    return 'Project đã đóng nên không thể thay đổi. Hãy liên hệ Giảng viên nếu cần mở lại.';
  }
  if (err.code === 'ALREADY_RUNNING') {
    return 'Một lần đồng bộ đang chạy. Hãy chờ nó kết thúc rồi thử lại.';
  }
  if (err.status === 403) return 'Chỉ Group Leader mới được thực hiện thao tác này.';
  if (err.status === 503) {
    return 'Hệ thống chưa kết nối được GitHub. Hãy báo quản trị viên kiểm tra cấu hình GitHub App.';
  }
  if (err.status === 404) {
    return 'Không tìm thấy nhóm hoặc bạn không có quyền xem. Hãy quay lại trang chủ.';
  }
  return 'Có lỗi không mong muốn. Hãy thử lại sau ít phút.';
}

type Load =
  | { state: 'loading' }
  | { state: 'ready'; status: RepositoryStatus | null }
  | { state: 'error'; message: string };

export function GroupRepositoryPage() {
  const { groupId = '' } = useParams();
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  // The API decides who is Leader: the candidates call only succeeds for the Leader.
  const [candidates, setCandidates] = useState<CandidateRepository[] | null>(null);
  // GitHub takes about a second to answer; until then we do not know whether this is the Leader.
  const [installUrl, setInstallUrl] = useState('');
  // The Leader went to GitHub to install the App: look for new repositories when they come back.
  const [installing, setInstalling] = useState(false);
  const [needsGithub, setNeedsGithub] = useState(false);
  const [checking, setChecking] = useState(true);
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  // Set when GitHub sends the Leader back here after linking their account.
  const [params, setParams] = useSearchParams();
  const flag = params.get('github');
  const [actionError, setActionError] = useState(() => {
    const message = flag ? GITHUB_MESSAGE[flag] : undefined;
    return message?.error ? `${message.title}. ${message.text}` : null;
  });

  useEffect(() => {
    if (!flag) return;
    if (flag === 'linked') toast.success(GITHUB_MESSAGE.linked!.title, { id: 'github-linked' });
    setParams({}, { replace: true });
  }, [flag, setParams]);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [confirmChange, setConfirmChange] = useState(false);

  const refresh = useCallback(
    () =>
      gitApi
        .getRepository(groupId)
        .then((status) => setLoad({ state: 'ready', status }))
        .catch((err: unknown) => {
          if (
            err instanceof ApiError &&
            err.status === 404 &&
            err.details.reason === 'NO_REPOSITORY'
          ) {
            setLoad({ state: 'ready', status: null });
          } else {
            setLoad({ state: 'error', message: explain(err) });
          }
        }),
    [groupId],
  );

  useEffect(() => {
    void refresh();
    gitApi
      .listCandidates(groupId)
      .then((r) => {
        setCandidates(r.repositories);
        setInstallUrl(r.installUrl);
      })
      .catch((err: unknown) => {
        if (err instanceof ApiError && err.details.reason === 'NO_GITHUB_ACCOUNT') {
          setCandidates([]);
          setNeedsGithub(true);
          return;
        }
        // 503 reaches only the Leader: GitHub is not configured on the server.
        if (err instanceof ApiError && err.status === 503) {
          setCandidates([]);
          setActionError(explain(err));
        } else {
          setCandidates(null);
        }
      })
      .finally(() => setChecking(false));
  }, [groupId, refresh]);

  useEffect(() => {
    if (!installing) return;
    const reload = () =>
      void gitApi
        .listCandidates(groupId)
        .then((r) => setCandidates(r.repositories))
        .catch(() => toast.error('Không tải lại được danh sách repository. Hãy tải lại trang.'));
    window.addEventListener('focus', reload);
    return () => window.removeEventListener('focus', reload);
  }, [installing, groupId]);

  const running = load.state === 'ready' && load.status?.lastRun?.status === 'RUNNING';
  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(() => void refresh(), POLL_MS);
    return () => clearTimeout(timer);
  }, [running, load, refresh]);

  async function act(action: () => Promise<unknown>, done: string) {
    setBusy(true);
    setActionError(null);
    try {
      await action();
      toast.success(done);
      await refresh();
    } catch (err) {
      setActionError(explain(err));
    } finally {
      setBusy(false);
    }
  }

  if (load.state === 'loading') return <p className="text-sm">Đang tải…</p>;
  if (load.state === 'error') {
    return (
      <Alert variant="destructive">
        <AlertTitle>Không tải được repository</AlertTitle>
        <AlertDescription>{load.message}</AlertDescription>
      </Alert>
    );
  }

  const status = load.status;
  const options = candidates?.filter((c) => c.fullName !== status?.fullName) ?? [];
  const selectedName = options.find((c) => String(c.githubRepoId) === selected)?.fullName;
  const link = () =>
    void act(async () => {
      await gitApi.link(groupId, Number(selected));
      setSelected('');
    }, 'Đã liên kết repository. Đang đồng bộ…');
  const installLink = installUrl && (
    <Button asChild variant={options.length ? 'outline' : 'primary'}>
      <a href={installUrl} target="_blank" rel="noreferrer" onClick={() => setInstalling(true)}>
        Cài GitHub App
        <ExternalLink aria-hidden />
        <span className="sr-only">(mở tab mới)</span>
      </a>
    </Button>
  );
  const picker = needsGithub ? (
    <Button onClick={() => window.location.assign(githubAccountApi.startUrl(pathname))}>
      Liên kết GitHub
    </Button>
  ) : (
    candidates && (
      <div className="space-y-2">
        <div className={cn('flex flex-wrap items-center gap-2', !status && 'justify-center')}>
          <Select value={selected} onValueChange={setSelected} disabled={options.length === 0}>
            <SelectTrigger className="w-72" aria-label="Chọn repository">
              <SelectValue
                placeholder={
                  options.length > 0
                    ? 'Chọn repository'
                    : status
                      ? 'Không có repository khác'
                      : 'Không có repository phù hợp'
                }
              />
            </SelectTrigger>
            <SelectContent>
              {options.map((c) => (
                <SelectItem key={c.githubRepoId} value={String(c.githubRepoId)}>
                  {c.fullName}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            disabled={busy || !selectedName}
            onClick={() => (status ? setConfirmChange(true) : link())}
          >
            Liên kết
          </Button>
          {installLink}
        </div>
        <p className="text-xs text-muted-foreground">
          Chỉ hiện repository đã cài GitHub App của hệ thống và tài khoản GitHub của bạn có quyền
          ghi. Không thấy repository? Bấm “Cài GitHub App” và chọn repository trên GitHub, rồi quay
          lại đây. Nếu repository của người khác, hãy nhờ chủ repository cài App và thêm bạn vào.
        </p>
      </div>
    )
  );

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Repository của nhóm</h1>
      {actionError && (
        <Alert variant="destructive">
          <AlertTitle>Thao tác chưa thành công</AlertTitle>
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      )}
      {status ? (
        <Card>
          <CardHeader>
            <CardTitle>{status.fullName}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {status.linkStatus === 'ACCESS_LOST' && (
              <Alert variant="destructive">
                <AlertTitle>Mất quyền truy cập repository</AlertTitle>
                <AlertDescription>
                  GitHub App không còn truy cập được repository này. Hãy cài lại App hoặc liên kết
                  repository khác.
                </AlertDescription>
              </Alert>
            )}
            {running ? (
              <p role="status" className="text-sm">
                Đang đồng bộ…
              </p>
            ) : status.lastRun?.status === 'FAILED' ? (
              <SyncStatus status="error" dataUntil={status.lastSyncedAt ?? ''} />
            ) : status.lastSyncedAt ? (
              <SyncStatus status="ok" syncedAt={status.lastSyncedAt} />
            ) : (
              <p className="text-sm">Chưa có lần đồng bộ nào thành công.</p>
            )}
            {status.lastRun?.status === 'FAILED' && status.lastRun.error && (
              <p className="text-sm text-secondary-foreground">
                Lần đồng bộ gần nhất lỗi: {status.lastRun.error}. Hãy thử "Đồng bộ ngay" sau ít
                phút.
              </p>
            )}
            {checking && (
              <p role="status" className="text-sm text-muted-foreground">
                Đang tải danh sách repository từ GitHub…
              </p>
            )}
            {(candidates || user?.role === 'INSTRUCTOR') && (
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  disabled={busy || running}
                  onClick={() => void act(() => gitApi.syncNow(groupId), 'Đã bắt đầu đồng bộ.')}
                >
                  Đồng bộ ngay
                </Button>
                {candidates && (
                  <Button variant="outline" disabled={busy} onClick={() => setConfirmUnlink(true)}>
                    Huỷ liên kết
                  </Button>
                )}
              </div>
            )}
            {candidates && (
              <div className="space-y-2 border-t pt-4">
                <p className="text-sm">
                  {needsGithub
                    ? 'Muốn đổi sang repository khác? Hãy liên kết tài khoản GitHub của bạn trước.'
                    : 'Đổi sang repository khác'}
                </p>
                {picker}
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <EmptyState
          title="Nhóm chưa liên kết repository"
          description={
            checking
              ? 'Đang tải danh sách repository từ GitHub…'
              : needsGithub
                ? 'Hãy liên kết tài khoản GitHub của bạn trước. Hệ thống chỉ hiện những repository mà bạn có quyền ghi.'
                : candidates
                  ? 'Chọn một repository đã cài GitHub App của hệ thống. Hệ thống sẽ đồng bộ ngay sau khi liên kết.'
                  : 'Group Leader cần liên kết repository để hệ thống lấy dữ liệu làm việc của nhóm.'
          }
          action={picker || undefined}
        />
      )}
      <UnattributedCommitsCard groupId={groupId} />
      <ConfirmDialog
        open={confirmChange}
        onOpenChange={setConfirmChange}
        title="Đổi repository của nhóm?"
        description={`Hệ thống sẽ ngừng đồng bộ ${status?.fullName} và chuyển sang ${selectedName}. Dữ liệu đã đồng bộ từ repository cũ vẫn được giữ và vẫn được tính.`}
        confirmLabel="Đổi repository"
        onConfirm={link}
      />
      <ConfirmDialog
        open={confirmUnlink}
        onOpenChange={setConfirmUnlink}
        title="Huỷ liên kết repository?"
        description="Hệ thống ngừng đồng bộ repository này. Dữ liệu đã đồng bộ vẫn được giữ và vẫn được tính. Bạn có thể liên kết lại sau."
        confirmLabel="Huỷ liên kết"
        onConfirm={() => void act(() => gitApi.unlink(groupId), 'Đã huỷ liên kết repository.')}
      />
    </div>
  );
}
