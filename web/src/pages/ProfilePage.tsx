import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router';
import { githubAccountApi, type LinkedGithub } from '@/api/git';
import { userApi } from '@/api/users';
import { ApiError } from '@/api/client';
import { useAuth } from '@/auth/AuthContext';
import { ROLE_LABEL } from '@/auth/roles';
import { ConfirmDialog } from '@/components/ConfirmDialog';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { formatDate } from '@/lib/date';

const inputClass =
  'w-full rounded-md border border-input bg-card px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring';

function failedField(err: ApiError): unknown {
  const fields = err.details.fields as { path?: unknown[] }[] | undefined;
  return fields?.[0]?.path?.[0];
}

type Notice = { kind: 'ok' | 'error'; text: string } | null;

function NoticeLine({ notice }: { notice: Notice }) {
  if (!notice) return null;
  const color =
    notice.kind === 'ok' ? 'bg-success-bg text-success-fg' : 'bg-danger-bg text-danger-fg';
  return (
    <p
      role={notice.kind === 'ok' ? 'status' : 'alert'}
      className={`rounded-md px-3 py-2 text-sm ${color}`}
    >
      {notice.text}
    </p>
  );
}

function ProfileForm() {
  const { user, updateProfile } = useAuth();
  const isStudent = user?.role === 'STUDENT';
  const [name, setName] = useState(user?.name ?? '');
  const [studentCode, setStudentCode] = useState(user?.studentCode ?? '');
  const [notice, setNotice] = useState<Notice>(null);
  const [saving, setSaving] = useState(false);
  const unchanged =
    name.trim() === user?.name && studentCode.trim().toUpperCase() === (user?.studentCode ?? '');

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const updated = await updateProfile(name, isStudent ? studentCode : undefined);
      setName(updated.name);
      setStudentCode(updated.studentCode ?? '');
      setNotice({ kind: 'ok', text: 'Đã cập nhật hồ sơ.' });
    } catch (err) {
      setNotice({
        kind: 'error',
        text:
          err instanceof ApiError && failedField(err) === 'name'
            ? 'Tên hiển thị phải có từ 1 đến 100 ký tự.'
            : err instanceof ApiError
              ? err.message
              : 'Không thể lưu hồ sơ. Vui lòng thử lại.',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-lg border bg-card p-6">
      <h2 className="font-semibold">Thông tin cá nhân</h2>
      <label className="block space-y-1 text-sm">
        <span>Tên hiển thị</span>
        <input
          required
          maxLength={100}
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
        />
      </label>
      {isStudent && (
        <label className="block space-y-1 text-sm">
          <span>MSSV</span>
          <input
            maxLength={20}
            value={studentCode}
            onChange={(e) => setStudentCode(e.target.value)}
            className={inputClass}
          />
          <span className="block text-xs text-muted-foreground">
            Giảng viên dùng MSSV để nhận ra bạn khi có người trùng tên.
          </span>
        </label>
      )}
      <NoticeLine notice={notice} />
      <Button type="submit" disabled={saving || !name.trim() || unchanged}>
        {saving ? 'Đang lưu…' : 'Lưu'}
      </Button>
    </form>
  );
}

function PasswordForm() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [confirm, setConfirm] = useState('');
  const [notice, setNotice] = useState<Notice>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (next !== confirm) {
      setNotice({ kind: 'error', text: 'Mật khẩu mới nhập lại không khớp.' });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      await userApi.changePassword(current, next);
      setCurrent('');
      setNext('');
      setConfirm('');
      setNotice({ kind: 'ok', text: 'Đã đổi mật khẩu.' });
    } catch (err) {
      const wrongCurrent = err instanceof ApiError && failedField(err) === 'currentPassword';
      setNotice({
        kind: 'error',
        text: wrongCurrent
          ? 'Mật khẩu hiện tại không đúng.'
          : err instanceof ApiError && err.code === 'VALIDATION_ERROR'
            ? 'Mật khẩu mới phải có từ 8 đến 72 ký tự.'
            : 'Không thể đổi mật khẩu. Vui lòng thử lại.',
      });
    } finally {
      setSaving(false);
    }
  }

  const field = (label: string, value: string, set: (v: string) => void, autoComplete: string) => (
    <label className="block space-y-1 text-sm">
      <span>{label}</span>
      <input
        type="password"
        required
        minLength={autoComplete === 'new-password' ? 8 : 1}
        maxLength={72}
        autoComplete={autoComplete}
        value={value}
        onChange={(e) => set(e.target.value)}
        className={inputClass}
      />
    </label>
  );

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-lg border bg-card p-6">
      <h2 className="font-semibold">Đổi mật khẩu</h2>
      {field('Mật khẩu hiện tại', current, setCurrent, 'current-password')}
      {field('Mật khẩu mới', next, setNext, 'new-password')}
      {field('Nhập lại mật khẩu mới', confirm, setConfirm, 'new-password')}
      <NoticeLine notice={notice} />
      <Button type="submit" disabled={saving}>
        {saving ? 'Đang lưu…' : 'Đổi mật khẩu'}
      </Button>
    </form>
  );
}

// UI-R7: each message says what happened and what to do next.
const GITHUB_MESSAGE: Record<string, { error: boolean; title: string; text: string }> = {
  linked: {
    error: false,
    title: 'Đã liên kết GitHub',
    text: 'Hoạt động Git của bạn sẽ được tính vào lần đồng bộ tiếp theo.',
  },
  denied: {
    error: true,
    title: 'Bạn chưa cấp quyền trên GitHub',
    text: 'Tài khoản chưa được liên kết. Bấm "Liên kết GitHub" và chọn Authorize để thử lại.',
  },
  taken: {
    error: true,
    title: 'Tài khoản GitHub này đã được liên kết với sinh viên khác',
    text: 'Hãy dùng tài khoản GitHub của chính bạn, hoặc nhờ Giảng viên kiểm tra nếu bạn cho rằng đây là nhầm lẫn.',
  },
  error: {
    error: true,
    title: 'Không thể liên kết GitHub',
    text: 'Phiên liên kết đã hết hạn hoặc GitHub gặp sự cố. Vui lòng thử lại.',
  },
};

function GithubCard() {
  const [params, setParams] = useSearchParams();
  const [account, setAccount] = useState<LinkedGithub | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const flag = params.get('github');
  // Keep the message in state: the flag is removed from the URL right after the first render.
  const [shown, setShown] = useState(() => (flag ? GITHUB_MESSAGE[flag] : undefined));

  useEffect(() => {
    githubAccountApi
      .get()
      .then(setAccount)
      .catch((err) => {
        if (!(err instanceof ApiError && err.status === 404)) setFailed(true);
      })
      .finally(() => setLoaded(true));
  }, []);

  // Drop the flag so a refresh does not repeat the message.
  useEffect(() => {
    if (flag) setParams({}, { replace: true });
  }, [flag, setParams]);

  async function unlink() {
    try {
      await githubAccountApi.unlink();
      setAccount(null);
      setShown({
        error: false,
        title: 'Đã huỷ liên kết GitHub',
        text: 'Bạn có thể liên kết lại bất cứ lúc nào.',
      });
    } catch {
      setShown(GITHUB_MESSAGE.error);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Tài khoản GitHub</CardTitle>
        <CardDescription>
          Dùng để nhận diện commit, pull request và review của bạn trong repository của nhóm.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {shown && (
          <Alert variant={shown.error ? 'destructive' : 'default'}>
            <AlertTitle>{shown.title}</AlertTitle>
            <AlertDescription>{shown.text}</AlertDescription>
          </Alert>
        )}
        {failed && (
          <p className="text-sm">Không tải được trạng thái liên kết. Vui lòng tải lại trang.</p>
        )}
        {loaded && !failed && account && (
          <div className="flex items-center justify-between gap-3">
            <p className="text-sm">
              <span className="font-medium">{account.githubLogin}</span>
              <span className="text-muted-foreground">
                {' '}
                · liên kết ngày {formatDate(account.linkedAt)}
              </span>
            </p>
            <Button variant="outline" onClick={() => setConfirmOpen(true)}>
              Huỷ liên kết
            </Button>
          </div>
        )}
        {loaded && !failed && !account && (
          <Button onClick={() => window.location.assign(githubAccountApi.startUrl('/profile'))}>
            Liên kết GitHub
          </Button>
        )}
      </CardContent>
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Huỷ liên kết GitHub?"
        description="Hoạt động Git của bạn sẽ không còn được gán cho bạn cho đến khi bạn liên kết lại."
        confirmLabel="Huỷ liên kết"
        destructive
        onConfirm={unlink}
      />
    </Card>
  );
}

export function ProfilePage() {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <div className="max-w-xl space-y-4">
      <div>
        <h1 className="text-xl font-semibold">Hồ sơ cá nhân</h1>
        <p className="text-sm text-muted-foreground">
          {user.email} · {ROLE_LABEL[user.role]}
        </p>
      </div>
      <ProfileForm />
      <PasswordForm />
      {user.role === 'STUDENT' && <GithubCard />}
    </div>
  );
}
