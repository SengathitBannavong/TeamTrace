import { Bell, ChevronsUpDown } from 'lucide-react';
import { NavLink, Outlet, useNavigate } from 'react-router';
import type { Role } from '@/api/auth';
import { useAuth } from '@/auth/AuthContext';
import { ROLE_LABEL } from '@/auth/roles';
import { Avatar } from '@/components/TaskCard';
import { Button } from '@/components/ui/button';
import { cn } from 'cn';

type NavItem = { to: string; label: string };

// Targets other than the role home are placeholders until those screens exist;
// an unknown path falls back to the role home.
const NAV: Record<Role, NavItem[]> = {
  STUDENT: [
    { to: '/student', label: 'Tổng quan của tôi' },
    { to: '/student/tasks', label: 'Task board' },
    { to: '/student/group', label: 'Nhóm' },
    { to: '/student/contribution', label: 'Đóng góp' },
    { to: '/student/peer-review', label: 'Peer Review' },
    { to: '/student/unknown-commits', label: 'Commit chưa xác định' },
  ],
  INSTRUCTOR: [
    { to: '/instructor/projects', label: 'Dự án của tôi' },
    { to: '/instructor', label: 'Dashboard' },
    { to: '/instructor/flags', label: 'Contribution Flag' },
    { to: '/instructor/groups', label: 'Phân nhóm' },
    { to: '/instructor/peer-review', label: 'Đợt Peer Review' },
    { to: '/instructor/settings', label: 'Cài đặt Project' },
  ],
  ADMIN: [{ to: '/admin', label: 'Quản lý tài khoản' }],
};

const linkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex items-center justify-between rounded-md px-3 py-2 text-sm',
    isActive ? 'bg-accent font-semibold text-primary' : 'text-secondary-foreground hover:bg-muted',
  );

function CountBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
      {count}
    </span>
  );
}

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  if (!user) return null;

  // No notification API yet (SCR-06); wire the real count here when it lands.
  const unreadNotifications = 0;

  async function onLogout() {
    await logout().catch(() => undefined);
    navigate('/login', { replace: true });
  }

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 flex h-screen w-(--sidebar-width) shrink-0 flex-col border-r bg-card p-4">
        <div className="mb-4 flex items-center gap-2 px-2 text-lg font-bold">
          <span className="size-5 rounded-md bg-primary" />
          TeamTrace
        </div>
        <div className="mb-4 flex items-center justify-between rounded-lg border px-3 py-2 shadow-sm">
          <div>
            <div className="text-xs text-muted-foreground">Project</div>
            <div className="text-sm font-semibold">Chưa chọn Project</div>
          </div>
          <ChevronsUpDown className="size-4 text-muted-foreground" />
        </div>
        <nav className="flex flex-col gap-1">
          {NAV[user.role].map((item) => (
            <NavLink key={item.to} to={item.to} end className={linkClass}>
              {item.label}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto space-y-1 border-t pt-3">
          <NavLink to="/notifications" className={linkClass}>
            <span className="flex items-center gap-2">
              <Bell className="size-4" />
              Thông báo
            </span>
            <CountBadge count={unreadNotifications} />
          </NavLink>
          <NavLink to="/profile" className={linkClass}>
            <span className="flex min-w-0 items-center gap-2">
              <Avatar name={user.name} className="size-8 text-xs" />
              <span className="min-w-0">
                <span className="block truncate font-semibold text-foreground">{user.name}</span>
                <span className="block text-xs font-normal text-muted-foreground">
                  {ROLE_LABEL[user.role]}
                </span>
              </span>
            </span>
          </NavLink>
          <Button variant="outline" size="sm" className="w-full" onClick={onLogout}>
            Đăng xuất
          </Button>
        </div>
      </aside>
      <main className="min-w-0 flex-1 p-(--gutter)">
        <div className="mx-auto max-w-(--content-max)">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
