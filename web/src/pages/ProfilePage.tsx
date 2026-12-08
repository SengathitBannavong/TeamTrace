import { useState, type FormEvent } from 'react';
import { userApi } from '@/api/users';
import { ApiError } from '@/api/client';
import { useAuth } from '@/auth/AuthContext';
import { ROLE_LABEL } from '@/auth/roles';
import { Button } from '@/components/ui/button';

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

function NameForm() {
  const { user, updateName } = useAuth();
  const [name, setName] = useState(user?.name ?? '');
  const [notice, setNotice] = useState<Notice>(null);
  const [saving, setSaving] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const updated = await updateName(name);
      setName(updated.name);
      setNotice({ kind: 'ok', text: 'Đã cập nhật tên hiển thị.' });
    } catch (err) {
      setNotice({
        kind: 'error',
        text:
          err instanceof ApiError && err.code === 'VALIDATION_ERROR'
            ? 'Tên hiển thị phải có từ 1 đến 100 ký tự.'
            : 'Không thể lưu tên. Vui lòng thử lại.',
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-lg border bg-card p-6">
      <h2 className="font-semibold">Tên hiển thị</h2>
      <input
        aria-label="Tên hiển thị"
        required
        maxLength={100}
        value={name}
        onChange={(e) => setName(e.target.value)}
        className={inputClass}
      />
      <NoticeLine notice={notice} />
      <Button type="submit" disabled={saving || !name.trim() || name.trim() === user?.name}>
        {saving ? 'Đang lưu…' : 'Lưu tên'}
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
      <NameForm />
      <PasswordForm />
    </div>
  );
}
