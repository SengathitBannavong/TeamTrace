import { useEffect, useState } from 'react';
import { Link, Outlet, useOutletContext, useParams } from 'react-router';
import { ApiError } from '@/api/client';
import { projectApi, type StudentProject } from '@/api/projects';
import { DetailHeader } from '@/components/DetailHeader';
import { EmptyState } from '@/components/EmptyState';
import { Tabs } from '@/components/Tabs';
import { projectFacts } from '@/lib/project';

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
                  ...projectFacts(project),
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
      <Tabs tabs={TABS} />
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
