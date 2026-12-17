import { useEffect, useState } from 'react';
import { Bell, ChevronsUpDown, Menu } from 'lucide-react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import type { Role } from '@/api/auth';
import { notificationsApi } from '@/api/notifications';
import { useAuth } from '@/auth/AuthContext';
import { ROLE_LABEL } from '@/auth/roles';
import { Avatar } from '@/components/TaskCard';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { cn } from 'cn';

type NavItem = { to: string; label: string };

// Targets other than the role home are placeholders until those screens exist;
// an unknown path falls back to the role home.
const NAV: Record<Role, NavItem[]> = {
  STUDENT: [
    { to: '/student', label: 'Tổng quan của tôi' },
    { to: '/student/group', label: 'Nhóm' },
    { to: '/student/feedback', label: 'Nhận xét từ giảng viên' },
    { to: '/student/contribution', label: 'Đóng góp' },
    { to: '/student/peer-review', label: 'Peer Review' },
    { to: '/student/unknown-commits', label: 'Commit chưa xác định' },
  ],
  INSTRUCTOR: [
    { to: '/instructor/projects', label: 'Dự án của tôi' },
    { to: '/instructor', label: 'Dashboard' },
    { to: '/instructor/feedback', label: 'Nhận xét' },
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

function Brand() {
  return (
    <div className="flex items-center gap-2 px-2 text-lg font-bold">
      <span className="size-5 rounded-md bg-primary" />
      TeamTrace
    </div>
  );
}

type SidebarProps = {
  role: Role;
  unread: number;
  name: string;
  onNavigate?: () => void;
  onLogout: () => void;
};

function SidebarContent({ role, unread, name, onNavigate, onLogout }: SidebarProps) {
  return (
    <>
      <Brand />
      <div className="my-4 flex items-center justify-between rounded-lg border px-3 py-2 shadow-sm">
        <div>
          <div className="text-xs text-muted-foreground">Project</div>
          <div className="text-sm font-semibold">Chưa chọn Project</div>
        </div>
        <ChevronsUpDown className="size-4 text-muted-foreground" />
      </div>
      <nav className="flex flex-col gap-1">
        {NAV[role].map((item) => (
          <NavLink key={item.to} to={item.to} end className={linkClass} onClick={onNavigate}>
            {item.label}
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto space-y-1 border-t pt-3">
        <NavLink to="/notifications" className={linkClass} onClick={onNavigate}>
          <span className="flex items-center gap-2">
            <Bell className="size-4" />
            Thông báo
          </span>
          <CountBadge count={unread} />
        </NavLink>
        <NavLink to="/profile" className={linkClass} onClick={onNavigate}>
          <span className="flex min-w-0 items-center gap-2">
            <Avatar name={name} className="size-8 text-xs" />
            <span className="min-w-0">
              <span className="block truncate font-semibold text-foreground">{name}</span>
              <span className="block text-xs font-normal text-muted-foreground">
                {ROLE_LABEL[role]}
              </span>
            </span>
          </span>
        </NavLink>
        <Button variant="outline" size="sm" className="w-full" onClick={onLogout}>
          Đăng xuất
        </Button>
      </div>
    </>
  );
}

export function AppLayout() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const { pathname } = useLocation();

  // No polling: the count refreshes on each route change.
  useEffect(() => {
    if (!user) return;
    void notificationsApi
      .list()
      .then(({ unreadCount }) => setUnread(unreadCount))
      .catch(() => undefined);
  }, [user, pathname]);

  if (!user) return null;

  async function onLogout() {
    setMenuOpen(false);
    await logout().catch(() => undefined);
    navigate('/login', { replace: true });
  }

  return (
    <div className="min-h-screen md:flex">
      <aside className="sticky top-0 hidden h-screen w-(--sidebar-width) shrink-0 flex-col border-r bg-card p-4 md:flex">
        <SidebarContent role={user.role} unread={unread} name={user.name} onLogout={onLogout} />
      </aside>
      <header className="sticky top-0 z-40 flex items-center gap-2 border-b bg-card px-2 py-2 md:hidden">
        <Button variant="ghost" size="icon" aria-label="Mở menu" onClick={() => setMenuOpen(true)}>
          <Menu className="size-5" />
        </Button>
        <Brand />
      </header>
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="w-(--sidebar-width) gap-0 p-4">
          <SheetTitle className="sr-only">Menu</SheetTitle>
          <SidebarContent
            role={user.role}
            unread={unread}
            name={user.name}
            onNavigate={() => setMenuOpen(false)}
            onLogout={onLogout}
          />
        </SheetContent>
      </Sheet>
      <main className="min-w-0 flex-1 p-4 md:p-(--gutter)">
        <div className="mx-auto max-w-(--content-max)">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
