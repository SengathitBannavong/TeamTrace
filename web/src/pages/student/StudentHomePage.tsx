import { useAuth } from '@/auth/AuthContext';

// Landing page for this role after sign-in; the role's features replace it in later issues.
export function StudentHomePage() {
  const { user } = useAuth();
  return (
    <div className="max-w-xl rounded-lg border bg-card p-6">
      <h1 className="mb-2 text-xl font-semibold">Trang sinh viên</h1>
      <p className="text-sm text-muted-foreground">Xin chào, {user?.name}.</p>
    </div>
  );
}
