import { useState, type FormEvent } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { authApi } from '@/api/auth';
import { ApiError } from '@/api/client';
import { useAuth } from '@/auth/AuthContext';
import { homeFor } from '@/auth/roles';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

function messageFor(err: unknown): string {
  if (err instanceof ApiError) {
    if (err.details.reason === 'EMAIL_TAKEN') return 'Email này đã được dùng. Hãy đăng nhập.';
    if (err.details.reason === 'STUDENT_CODE_TAKEN') return err.message;
    if (err.code === 'VALIDATION_ERROR')
      return 'Kiểm tra lại họ tên, MSSV (5–20 chữ hoặc số), email và mật khẩu (8–72 ký tự).';
  }
  return 'Không thể đăng ký. Vui lòng thử lại.';
}

// UC21: public sign-up creates a Student account only (AS-04).
export function RegisterPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [studentCode, setStudentCode] = useState('');
  const [isInstructor, setIsInstructor] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (user) return <Navigate to={homeFor(user.role)} replace />;

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await authApi.register(name, email, password, isInstructor ? null : studentCode);
    } catch (err) {
      setError(messageFor(err));
      setSubmitting(false);
      return;
    }
    // The account exists from here on: if signing in fails, the login page is the way forward.
    await login(email, password).catch(() => navigate('/login', { replace: true }));
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-4">
      <form
        onSubmit={(e) => void onSubmit(e)}
        className="w-full max-w-sm space-y-4 rounded-lg border bg-card p-6"
      >
        <div className="space-y-1">
          <h1 className="text-xl font-semibold">Đăng ký tài khoản</h1>
          <p className="text-sm text-muted-foreground">
            Tài khoản mới là Student. Giảng viên cần Admin cấp quyền sau khi đăng ký.
          </p>
        </div>
        <div className="space-y-1">
          <Label htmlFor="name">Họ và tên</Label>
          <Input
            id="name"
            autoComplete="name"
            required
            pattern=".*\S.*"
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="studentCode">MSSV</Label>
          <Input
            id="studentCode"
            required
            disabled={isInstructor}
            pattern="\s*[A-Za-z0-9]{5,20}\s*"
            title="5–20 chữ hoặc số, ví dụ 20225678"
            value={studentCode}
            onChange={(e) => setStudentCode(e.target.value)}
          />
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input
              type="checkbox"
              checked={isInstructor}
              onChange={(e) => setIsInstructor(e.target.checked)}
            />
            Tôi là giảng viên, không có MSSV
          </label>
        </div>
        <div className="space-y-1">
          <Label htmlFor="email">Email</Label>
          <Input
            id="email"
            type="email"
            autoComplete="email"
            required
            maxLength={255}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>
        <div className="space-y-1">
          <Label htmlFor="password">Mật khẩu</Label>
          <Input
            id="password"
            type="password"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={72}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          <p className="text-xs text-muted-foreground">Ít nhất 8 ký tự.</p>
        </div>
        {error && (
          <p role="alert" className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger-fg">
            {error}
          </p>
        )}
        <Button type="submit" className="w-full" disabled={submitting}>
          {submitting ? 'Đang đăng ký…' : 'Đăng ký'}
        </Button>
        <p className="text-center text-sm text-muted-foreground">
          Đã có tài khoản?{' '}
          <Link to="/login" className="text-primary hover:underline">
            Đăng nhập
          </Link>
        </p>
      </form>
    </div>
  );
}
