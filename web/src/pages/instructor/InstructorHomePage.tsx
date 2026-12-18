import { useAuth } from '@/auth/AuthContext';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { projectApi, type StudentProject } from '@/api/projects';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ApiError } from '@/api/client';

export function InstructorHomePage() {
  const { user } = useAuth();
  const [projects, setProjects] = useState<StudentProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleteProject, setDeleteProject] = useState<StudentProject | null>(null);
  const [confirmationName, setConfirmationName] = useState('');

  useEffect(() => {
    let active = true;
    void projectApi
      .listMine()
      .then((result) => {
        if (active) setProjects(result.projects);
      })
      .catch(() => {
        if (active) setError('Không thể tải danh sách Project.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function closeProject(project: StudentProject) {
    setError(null);
    try {
      const { project: closed } = await projectApi.close(project.id);
      setProjects((current) => current.map((item) => (item.id === closed.id ? closed : item)));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể đóng Project.');
    }
  }

  async function confirmDelete(event: FormEvent) {
    event.preventDefault();
    if (!deleteProject) return;
    setError(null);
    try {
      await projectApi.delete(deleteProject.id, confirmationName);
      setProjects((current) => current.filter((item) => item.id !== deleteProject.id));
      setDeleteProject(null);
      setConfirmationName('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể xoá Project.');
    }
  }

  return (
    <div className="space-y-4">
      <header>
        <h1 className="mb-1 text-xl font-semibold">Trang giảng viên</h1>
        <p className="text-sm text-muted-foreground">Xin chào, {user?.name}.</p>
      </header>
      {error && (
        <p role="alert" className="rounded-md bg-danger-bg p-3 text-sm text-danger-fg">
          {error}
        </p>
      )}
      {loading ? (
        <p className="text-sm text-muted-foreground">Đang tải Project…</p>
      ) : (
        <ul className="space-y-3">
          {projects.map((project) => (
            <li
              key={project.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4"
            >
              <div>
                <h2 className="font-semibold">{project.name}</h2>
                <p className="text-sm text-muted-foreground">
                  {project.status === 'ACTIVE' ? 'Đang hoạt động' : 'Đã đóng'}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" asChild>
                  <Link to={`/instructor/projects/${project.id}`}>Xem tổng quan</Link>
                </Button>
                {project.status === 'ACTIVE' && (
                  <Button variant="outline" onClick={() => void closeProject(project)}>
                    Đóng Project
                  </Button>
                )}
                <Button
                  variant="destructive"
                  onClick={() => {
                    setConfirmationName('');
                    setDeleteProject(project);
                  }}
                >
                  Xoá Project
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <Dialog
        open={deleteProject !== null}
        onOpenChange={(open) => {
          if (!open) {
            setDeleteProject(null);
            setConfirmationName('');
          }
        }}
      >
        <DialogContent>
          <form onSubmit={(event) => void confirmDelete(event)} className="space-y-4">
            <DialogHeader>
              <DialogTitle>Xoá Project</DialogTitle>
              <DialogDescription>
                Nhập chính xác tên Project <strong>{deleteProject?.name}</strong> để xác nhận.
              </DialogDescription>
            </DialogHeader>
            <Input
              value={confirmationName}
              onChange={(event) => setConfirmationName(event.target.value)}
              placeholder={deleteProject?.name}
            />
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDeleteProject(null)}>
                Huỷ
              </Button>
              <Button type="submit" variant="destructive">
                Xoá toàn bộ dữ liệu
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
