import { NavLink } from 'react-router';
import { cn } from 'cn';

/** The sub-pages of a Project, under its header. */
export function Tabs({ tabs }: { tabs: { to: string; label: string }[] }) {
  return (
    <nav aria-label="Các phần của Project" className="flex gap-1 overflow-x-auto border-b">
      {tabs.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          end
          className={({ isActive }) =>
            cn(
              'shrink-0 border-b-2 px-3 py-2 text-sm',
              isActive
                ? 'border-primary font-semibold text-primary'
                : 'border-transparent text-secondary-foreground hover:text-foreground',
            )
          }
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}
