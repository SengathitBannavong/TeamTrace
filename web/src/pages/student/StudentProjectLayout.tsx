import { useCallback, useEffect, useState } from 'react';
import { Link, Outlet, useOutletContext, useParams } from 'react-router';
import { projectApi, type StudentProject } from '@/api/projects';
import { getMyReports, type MyReport } from '@/api/report';
import { useAuth } from '@/auth/AuthContext';
import { DetailHeader } from '@/components/DetailHeader';
import { Tabs } from '@/components/Tabs';
import { projectFacts } from '@/lib/project';
import { studentTabs } from '@/lib/studentTabs';

type StudentProjectContext = {
  project: StudentProject | null;
  /** Call after joining, leaving or handing over a Group: the tabs depend on it. */
  reloadProject: () => Promise<void>;
};

export const useStudentProject = () => useOutletContext<StudentProjectContext>();

/** Project header and tabs of a Student. An Instructor opens the same Group pages without them. */
export function StudentProjectLayout() {
  const { projectId, groupId } = useParams();
  const { user } = useAuth();
  const isStudent = user?.role === 'STUDENT';
  const [projects, setProjects] = useState<StudentProject[]>([]);
  const [groups, setGroups] = useState<MyReport[]>([]);

  const reloadProject = useCallback(async () => {
    if (!isStudent) return;
    // The page below reports its own errors; without these only the header is missing.
    await Promise.all([
      projectApi.listMine().then((r) => setProjects(r.projects)),
      getMyReports().then((r) => setGroups(r.reports)),
    ]).catch(() => undefined);
  }, [isStudent]);

  useEffect(() => {
    void reloadProject();
  }, [reloadProject, projectId, groupId]);

  const group = groups.find((g) => (groupId ? g.groupId === groupId : g.projectId === projectId));
  const project = projects.find((p) => p.id === (projectId ?? group?.projectId)) ?? null;
  const locked = project?.groupingLocked && project.status !== 'CLOSED';

  return (
    <div className="space-y-4">
      {isStudent && (
        <header>
          <Link to="/student/groups" className="text-sm text-muted-foreground hover:underline">
            ← Project &amp; Group
          </Link>
          <DetailHeader
            title={project?.name ?? 'Project'}
            facts={
              project
                ? [
                    ...projectFacts(project),
                    { label: 'Chia Group', value: project.groupingLocked ? 'Đã khoá' : 'Đang mở' },
                    { label: 'Group của tôi', value: group?.groupName ?? 'Chưa có' },
                  ]
                : []
            }
          >
            {locked && (
              <p className="text-sm text-secondary-foreground">
                Giảng viên đã khoá chia Group: không thể tạo, tham gia hoặc rời Group.
              </p>
            )}
          </DetailHeader>
        </header>
      )}
      {project && <Tabs tabs={studentTabs(project.id, group)} />}
      <Outlet context={{ project, reloadProject } satisfies StudentProjectContext} />
    </div>
  );
}
