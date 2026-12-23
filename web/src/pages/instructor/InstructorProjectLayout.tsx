import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useOutletContext, useParams } from 'react-router';
import { ApiError } from '@/api/client';
import { projectApi, type StudentProject } from '@/api/projects';
import { DetailHeader } from '@/components/DetailHeader';
import { EmptyState } from '@/components/EmptyState';
import { Toaster } from '@/components/ui/sonner';
import { formatDate } from '@/lib/date';
import { cn } from 'cn';

const TABS = [
  { to: '', label: 'Tổng quan' },
  { to: 'flags', label: 'Contribution Flag' },
  { to: 'grouping', label: 'Phân nhóm' },
  { to: 'peer-review', label: 'Peer Review' },
  { to: 'feedback', label: 'Nhận xét' },
];

type ProjectContext = {
  project: StudentProject;
  /** BR-27: a closed Project is read-only, so pages hide what would change it. */
  closed: boolean;
  updateProject: (changes: Partial<StudentProject>) => void;
};

// Pages under /instructor/projects/:projectId only render once the Project is loaded.
export const useProject = () => useOutletContext<ProjectContext>();

export function InstructorProjectLayout() {
  const { projectId = '' } = useParams();
  const [project, setProject] = useState<StudentProject | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    projectApi
      .get(projectId)
      .then((r) => {
        if (!active) return;
        setProject(r.project);
        setError(null);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof ApiError ? err.message : 'Không thể tải Project.');
      });
    return () => {
      active = false;
    };
  }, [projectId]);

  const closed = project?.status === 'CLOSED';
  const context: ProjectContext | null = project && {
    project,
    closed,
    updateProject: (changes) => setProject((current) => current && { ...current, ...changes }),
  };

  return (
    <div className="space-y-4">
      <Toaster />
      <header>
        <Link
          to={closed ? '/instructor/archive' : '/instructor'}
          className="text-sm text-muted-foreground hover:underline"
        >
          ← {closed ? 'Lưu trữ' : 'Dashboard'}
        </Link>
        <DetailHeader
          title={project?.name ?? 'Project'}
          facts={
            project
              ? [
                  { label: 'Học phần', value: project.courseCode },
                  { label: 'Lớp', value: project.classCode },
                  { label: 'Học kỳ', value: project.term },
                  {
                    label: 'Thời gian',
                    value: `${formatDate(project.startDate)} – ${formatDate(project.endDate)}`,
                  },
                  { label: 'Trạng thái', value: closed ? 'Đã đóng, chỉ xem' : 'Đang hoạt động' },
                  {
                    label: 'Join Code',
                    value: !closed && project.joinCode && (
                      <span className="font-mono select-all">{project.joinCode}</span>
                    ),
                  },
                ]
              : []
          }
        />
      </header>
      <nav aria-label="Các phần của Project" className="flex gap-1 overflow-x-auto border-b">
        {TABS.map((tab) => (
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
      {error ? (
        <EmptyState title="Không tải được Project" description={error} />
      ) : context ? (
        <Outlet context={context} />
      ) : (
        <p className="text-sm text-muted-foreground">Đang tải Project…</p>
      )}
    </div>
  );
}
