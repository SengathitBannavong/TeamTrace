import { useAuth } from '@/auth/AuthContext';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { projectApi, type StudentProject } from '@/api/projects';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ConfirmDialog';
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
import { ProjectFormDialog } from '@/components/ProjectFormDialog';
import { ProjectSettingsDialog } from '@/components/ProjectSettingsDialog';
import { ProjectSectionList } from '@/components/ProjectSectionList';
import { formatDate } from '@/lib/date';

export function InstructorHomePage() {
  const { user } = useAuth();
  const [projects, setProjects] = useState<StudentProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleteProject, setDeleteProject] = useState<StudentProject | null>(null);
  const [closeTarget, setCloseTarget] = useState<StudentProject | null>(null);
  const [newCodeFor, setNewCodeFor] = useState<StudentProject | null>(null);
  const [confirmationName, setConfirmationName] = useState('');
  // null: closed; 'new': create; a Project: edit it.
  const [formFor, setFormFor] = useState<StudentProject | 'new' | null>(null);

  const [settingsFor, setSettingsFor] = useState<StudentProject | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function copyJoinCode(projectId: string, code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(projectId);
    } catch {
      setError('Không thể sao chép. Hãy chọn và sao chép Join Code bằng tay.');
    }
  }

  function saved(project: StudentProject) {
    setProjects((current) => [project, ...current.filter((item) => item.id !== project.id)]);
    setFormFor(null);
  }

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

  async function regenerateJoinCode(project: StudentProject) {
    setError(null);
    try {
      const { project: updated } = await projectApi.regenerateJoinCode(project.id);
      setProjects((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setCopiedId(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể tạo Join Code mới.');
    }
  }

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
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="mb-1 text-xl font-semibold">Trang giảng viên</h1>
          <p className="text-sm text-muted-foreground">Xin chào, {user?.name}.</p>
        </div>
        <Button onClick={() => setFormFor('new')}>Tạo Project</Button>
      </header>
      {error && (
        <p role="alert" className="rounded-md bg-danger-bg p-3 text-sm text-danger-fg">
          {error}
        </p>
      )}
      {loading ? (
        <p className="text-sm text-muted-foreground">Đang tải Project…</p>
      ) : (
        <ProjectSectionList
          projects={projects}
          renderItem={(project) => (
            <li
              key={project.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-lg border p-4"
            >
              <div>
                <h2 className="font-semibold">{project.name}</h2>
                <p className="text-sm text-muted-foreground">
                  {project.courseCode} · Lớp {project.classCode} · {formatDate(project.startDate)} –{' '}
                  {formatDate(project.endDate)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {project.status === 'ACTIVE'
                    ? `Đang hoạt động · tự đóng ngày ${formatDate(project.closesAt)}`
                    : 'Đã đóng'}
                </p>
                {project.status === 'ACTIVE' && project.joinCode && (
                  <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                    Join Code:
                    <code className="rounded bg-muted px-2 py-0.5 font-semibold tracking-wider select-all">
                      {project.joinCode}
                    </code>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => void copyJoinCode(project.id, project.joinCode!)}
                    >
                      {copiedId === project.id ? 'Đã sao chép' : 'Sao chép'}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setNewCodeFor(project)}>
                      Tạo mã mới
                    </Button>
                  </p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" asChild>
                  <Link to={`/instructor/projects/${project.id}`}>Xem tổng quan</Link>
                </Button>
                {project.status === 'ACTIVE' && (
                  <>
                    <Button variant="outline" onClick={() => setFormFor(project)}>
                      Sửa
                    </Button>
                    <Button variant="outline" onClick={() => setSettingsFor(project)}>
                      Cài đặt
                    </Button>
                    <Button variant="outline" onClick={() => setCloseTarget(project)}>
                      Đóng Project
                    </Button>
                  </>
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
          )}
        />
      )}

      {formFor !== null && (
        <ProjectFormDialog
          project={formFor === 'new' ? undefined : formFor}
          onClose={() => setFormFor(null)}
          onSaved={saved}
        />
      )}

      {settingsFor && (
        <ProjectSettingsDialog projectId={settingsFor.id} onClose={() => setSettingsFor(null)} />
      )}

      <ConfirmDialog
        open={newCodeFor !== null}
        onOpenChange={(open) => !open && setNewCodeFor(null)}
        title="Tạo Join Code mới?"
        description={`Mã ${newCodeFor?.joinCode ?? ''} sẽ ngừng hoạt động ngay. Student đã tham gia không bị ảnh hưởng.`}
        confirmLabel="Tạo mã mới"
        onConfirm={() => newCodeFor && void regenerateJoinCode(newCodeFor)}
      />

      <ConfirmDialog
        open={closeTarget !== null}
        onOpenChange={(open) => !open && setCloseTarget(null)}
        title="Đóng Project?"
        description={
          <>
            <strong>{closeTarget?.name}</strong> sẽ chỉ còn xem được, việc đồng bộ và phân tích dừng
            lại. Không thể mở lại Project đã đóng.
          </>
        }
        confirmLabel="Đóng Project"
        destructive
        onConfirm={() => closeTarget && void closeProject(closeTarget)}
      />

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
