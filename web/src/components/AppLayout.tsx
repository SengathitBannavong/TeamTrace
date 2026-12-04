import { NavLink, Outlet } from 'react-router';

// App shell: sidebar 248px (design tokens) + content. Add nav items as pages arrive.
export function AppLayout() {
  return (
    <div className="flex min-h-screen">
      <aside className="w-62 shrink-0 border-r bg-card p-4">
        <div className="mb-6 text-lg font-semibold">TeamTrace</div>
        <nav className="flex flex-col gap-1 text-sm">
          <NavLink
            to="/"
            className={({ isActive }) =>
              'rounded-md px-3 py-2 ' +
              (isActive ? 'bg-accent text-accent-foreground' : 'hover:bg-muted')
            }
          >
            Tổng quan
          </NavLink>
        </nav>
      </aside>
      <main className="flex-1 p-6">
        <Outlet />
      </main>
    </div>
  );
}
