import { Fragment, useEffect, useState, type ReactNode } from 'react';
import {
  Archive,
  Bell,
  ChartColumn,
  Flag,
  FolderKanban,
  LayoutDashboard,
  Menu,
  MessageSquare,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import type { Role } from '@/api/auth';
import { notificationsApi } from '@/api/notifications';
import { useAuth } from '@/auth/AuthContext';
import { ROLE_LABEL } from '@/auth/roles';
import { Avatar } from '@/components/TaskCard';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { Toaster } from '@/components/ui/sonner';
import { loadPendingFlags, type PendingFlags } from '@/lib/pendingFlags';
import { cn } from 'cn';

type NavItem = {
  to: string;
  label: string;
  icon: LucideIcon;
  /** Paths of the sub-pages that keep this entry highlighted. */
  below?: string[];
  /** Starts a new part of the menu under this heading. */
  section?: string;
};

// Main pages only: the sub-pages of a Project are tabs on its page (StudentProjectLayout,
// InstructorProjectLayout), so the menu stays short however many Projects there are.
// Only screens that exist: whoever builds a new screen adds its entry in the same PR (#151).
const NAV: Record<Role, NavItem[]> = {
  STUDENT: [
    { to: '/student', label: 'Tổng quan của tôi', icon: LayoutDashboard },
    {
      to: '/student/groups',
      label: 'Project & Group',
      icon: FolderKanban,
      below: ['/student/groups/', '/student/projects/', '/groups/'],
    },
    {
      to: '/student/indicators',
      label: 'Chỉ số của tôi',
      icon: ChartColumn,
      section: 'Đóng góp của tôi',
    },
    { to: '/student/flags', label: 'Cờ đóng góp', icon: Flag, below: ['/student/flags/'] },
    {
      to: '/student/peer-review',
      label: 'Peer Review',
      icon: Users,
      section: 'Đánh giá và nhận xét',
    },
    { to: '/student/feedback', label: 'Nhận xét từ giảng viên', icon: MessageSquare },
  ],
  INSTRUCTOR: [
    { to: '/instructor', label: 'Dashboard', icon: LayoutDashboard },
    { to: '/instructor/flags', label: 'Cờ cần xem xét', icon: Flag },
    { to: '/instructor/archive', label: 'Lưu trữ', icon: Archive },
  ],
  ADMIN: [{ to: '/admin', label: 'Quản lý tài khoản', icon: Users }],
};

// More than this and the menu links to the Dashboard instead.
const MENU_PROJECTS = 5;

const linkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    'flex items-center justify-between rounded-md px-3 py-2 text-sm',
    isActive
      ? 'bg-accent font-semibold text-primary'
      : 'font-medium text-foreground hover:bg-muted',
  );

function CountBadge({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <span className="rounded-full bg-primary px-2 py-0.5 text-xs font-semibold text-primary-foreground">
      {count}
    </span>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <div className="mt-4 mb-1 px-3 text-[11px] font-semibold tracking-wider text-muted-foreground uppercase">
      {children}
    </div>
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
  pending: PendingFlags;
  name: string;
  onNavigate?: () => void;
  onLogout: () => void;
};

function SidebarContent({ role, unread, pending, name, onNavigate, onLogout }: SidebarProps) {
  const { pathname } = useLocation();
  // The open Project stays listed even past the limit, so the menu always shows where you are.
  const listed = pending.filter(
    ({ project }, i) => i < MENU_PROJECTS || pathname.includes(project.id),
  );
  const pendingCount = pending.reduce((n, { flags }) => n + flags.length, 0);
  return (
    <>
      <Brand />
      <nav className="my-4 flex min-h-0 flex-col gap-1 overflow-y-auto">
        {NAV[role].map((item) => (
          <Fragment key={item.to}>
            {item.section && <SectionTitle>{item.section}</SectionTitle>}
            <NavLink
              to={item.to}
              end
              className={({ isActive }) =>
                linkClass({
                  isActive: isActive || !!item.below?.some((path) => pathname.startsWith(path)),
                })
              }
              onClick={onNavigate}
            >
              <span className="flex items-center gap-2">
                <item.icon aria-hidden className="size-4 shrink-0" />
                {item.label}
              </span>
              {item.to === '/instructor/flags' && <CountBadge count={pendingCount} />}
            </NavLink>
          </Fragment>
        ))}
        {pending.length > 0 && <SectionTitle>Project đang diễn ra</SectionTitle>}
        {listed.map(({ project }) => (
          <NavLink
            key={project.id}
            to={`/instructor/projects/${project.id}`}
            className={linkClass}
            onClick={onNavigate}
          >
            <span className="line-clamp-2">{project.name}</span>
          </NavLink>
        ))}
        {pending.length > listed.length && (
          <Link
            to="/instructor"
            className="px-3 py-2 text-sm text-primary hover:underline"
            onClick={onNavigate}
          >
            Xem tất cả ({pending.length})
          </Link>
        )}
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
  const [pending, setPending] = useState<PendingFlags>([]);
  const { key } = useLocation();

  // No polling: the counts and the Project list refresh on each navigation.
  useEffect(() => {
    if (!user) return;
    void notificationsApi
      .list()
      .then(({ unreadCount }) => setUnread(unreadCount))
      .catch(() => undefined);
    if (user.role !== 'INSTRUCTOR') return;
    void loadPendingFlags()
      .then(setPending)
      .catch(() => undefined);
  }, [user, key]);

  if (!user) return null;

  async function onLogout() {
    setMenuOpen(false);
    await logout().catch(() => undefined);
    navigate('/login', { replace: true });
  }

  return (
    <div className="min-h-screen md:flex">
      <aside className="sticky top-0 hidden h-screen w-(--sidebar-width) shrink-0 flex-col border-r bg-card p-4 md:flex">
        <SidebarContent
          role={user.role}
          unread={unread}
          pending={pending}
          name={user.name}
          onLogout={onLogout}
        />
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
            pending={pending}
            name={user.name}
            onNavigate={() => setMenuOpen(false)}
            onLogout={onLogout}
          />
        </SheetContent>
      </Sheet>
      {/* The only one: a page calls toast(), and the message survives a change of page. */}
      <Toaster />
      <main className="min-w-0 flex-1 p-4 md:p-(--gutter)">
        <div className="mx-auto max-w-(--content-max)">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
