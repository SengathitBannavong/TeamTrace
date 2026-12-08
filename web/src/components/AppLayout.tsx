import { NavLink, Outlet, useNavigate } from 'react-router';
import { useAuth } from '@/auth/AuthContext';
import { homeFor, ROLE_LABEL } from '@/auth/roles';
import { Button } from '@/components/ui/button';

const navClass = ({ isActive }: { isActive: boolean }) =>
  'rounded-md px-3 py-2 ' + (isActive ? 'bg-accent text-accent-foreground' : 'hover:bg-muted');

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  if (!user) return null;

  async function onLogout() {
    await logout().catch(() => undefined);
    navigate('/login', { replace: true });
  }

  return (
    <div className="flex min-h-screen">
      <aside className="flex w-62 shrink-0 flex-col border-r bg-card p-4">
        <div className="mb-6 text-lg font-semibold">TeamTrace</div>
        <nav className="flex flex-col gap-1 text-sm">
          <NavLink to={homeFor(user.role)} className={navClass}>
            Tổng quan
          </NavLink>
          <NavLink to="/profile" className={navClass}>
            Hồ sơ
          </NavLink>
        </nav>
        <div className="mt-auto space-y-2 border-t pt-4 text-sm">
          <div>
            <div className="font-medium">{user.name}</div>
            <div className="text-muted-foreground">{ROLE_LABEL[user.role]}</div>
          </div>
          <Button variant="outline" size="sm" className="w-full" onClick={onLogout}>
            Đăng xuất
          </Button>
        </div>
      </aside>
      <main className="flex-1 p-6">
        <Outlet />
      </main>
    </div>
  );
}
