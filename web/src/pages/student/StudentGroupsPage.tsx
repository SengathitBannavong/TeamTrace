import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { projectApi, type StudentProject } from '@/api/projects';
import { EmptyState } from '@/components/EmptyState';
import { Button } from '@/components/ui/button';

export function StudentGroupsPage() {
  const [projects, setProjects] = useState<StudentProject[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void projectApi
      .listMine()
      .then(({ projects: listed }) => active && setProjects(listed))
      .catch(() => active && setError('Không thể tải danh sách Project. Hãy tải lại trang.'));
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Project &amp; Group</h1>
      {error ? (
        <p role="alert" className="text-sm text-danger-fg">
          {error}
        </p>
      ) : !projects ? (
        <p className="text-sm">Đang tải…</p>
      ) : projects.length === 0 ? (
        <EmptyState
          title="Bạn chưa tham gia Project nào"
          description="Nhập Join Code ở Tổng quan của tôi để tham gia Project."
          action={
            <Button asChild variant="outline">
              <Link to="/student">Về Tổng quan</Link>
            </Button>
          }
        />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2">
          {projects.map((project) => (
            <li key={project.id} className="flex flex-col gap-3 rounded-xl border bg-card p-4">
              <div>
                <h2 className="font-semibold wrap-anywhere">{project.name}</h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {project.courseCode} · Lớp {project.classCode} · Học kỳ {project.term}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {project.status === 'ACTIVE' ? 'Đang hoạt động' : 'Đã đóng'}
                  {project.groupingLocked && ' · Đã khoá chia Group'}
                </p>
              </div>
              <Button asChild variant="outline" size="sm" className="self-start">
                <Link to={`/student/projects/${project.id}/groups`}>Xem Group</Link>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
