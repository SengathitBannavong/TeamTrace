import { useAuth } from '@/auth/AuthContext';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { toast } from 'sonner';
import { projectApi, type StudentProject } from '@/api/projects';
import { getProjectReport, type ProjectReport } from '@/api/report';
import { ActionMenu } from '@/components/ActionMenu';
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
import { countOpenFlags } from '@/lib/report';

// FR46: the archive is the same list, filtered to closed Projects.
export function InstructorHomePage({ archive = false }: { archive?: boolean }) {
  const { user } = useAuth();
  const navigate = useNavigate();
  // Same page, new navigation: the menu reloads its Project list.
  const refreshMenu = () =>
    void navigate(archive ? '/instructor/archive' : '/instructor', { replace: true });
  const [projects, setProjects] = useState<StudentProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deleteProject, setDeleteProject] = useState<StudentProject | null>(null);
  const [closeTarget, setCloseTarget] = useState<StudentProject | null>(null);
  const [newCodeFor, setNewCodeFor] = useState<StudentProject | null>(null);
  const [confirmationName, setConfirmationName] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // null: closed; 'new': create; a Project: edit it.
  const [formFor, setFormFor] = useState<StudentProject | 'new' | null>(null);

  const [settingsFor, setSettingsFor] = useState<StudentProject | null>(null);

  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function copyJoinCode(projectId: string, code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(projectId);
    } catch {
      toast.error('Không thể sao chép. Hãy chọn và sao chép Join Code bằng tay.');
    }
  }

  function saved(project: StudentProject) {
    setProjects((current) => [project, ...current.filter((item) => item.id !== project.id)]);
    setFormFor(null);
    toast.success(
      formFor === 'new' ? `Đã tạo Project “${project.name}”.` : `Đã lưu Project “${project.name}”.`,
    );
    refreshMenu();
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
    try {
      const { project: updated } = await projectApi.regenerateJoinCode(project.id);
      setProjects((current) => current.map((item) => (item.id === updated.id ? updated : item)));
      setCopiedId(null);
      toast.success(`Đã tạo Join Code mới: ${updated.joinCode}. Mã cũ không còn dùng được.`);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Không thể tạo Join Code mới.');
    }
  }

  async function closeProject(project: StudentProject) {
    try {
      const { project: closed } = await projectApi.close(project.id);
      setProjects((current) => current.map((item) => (item.id === closed.id ? closed : item)));
      toast.success(`Đã đóng Project “${closed.name}”. Xem lại trong mục Lưu trữ.`);
      refreshMenu();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : 'Không thể đóng Project.');
    }
  }

  async function confirmDelete(event: FormEvent) {
    event.preventDefault();
    if (!deleteProject) return;
    try {
      await projectApi.delete(deleteProject.id, confirmationName);
      setProjects((current) => current.filter((item) => item.id !== deleteProject.id));
      toast.success(`Đã xoá Project “${deleteProject.name}”.`);
      setDeleteProject(null);
      setConfirmationName('');
      refreshMenu();
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : 'Không thể xoá Project.');
    }
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="mb-1 text-xl font-semibold">
            {archive ? 'Project lưu trữ' : 'Trang giảng viên'}
          </h1>
          <p className="text-sm text-muted-foreground">
            {archive
              ? 'Project đã đóng: chỉ xem được, dữ liệu và kết quả được giữ nguyên.'
              : `Xin chào, ${user?.name}.`}
          </p>
        </div>
        {!archive && <Button onClick={() => setFormFor('new')}>Tạo Project</Button>}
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
          only={archive ? 'archived' : 'active'}
          renderItem={(project) => (
            <li key={project.id} className="space-y-3 rounded-xl border bg-card p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <h2 className="font-semibold wrap-anywhere">
                    <Link to={`/instructor/projects/${project.id}`} className="hover:underline">
                      {project.name}
                    </Link>
                  </h2>
                  <p className="text-sm text-muted-foreground">
                    {project.courseCode} · Lớp {project.classCode} · {formatDate(project.startDate)}{' '}
                    – {formatDate(project.endDate)}
                    {project.status === 'ACTIVE' &&
                      ` · tự đóng ngày ${formatDate(project.closesAt)}`}
                  </p>
                </div>
                <div className="flex items-center gap-1">
                  <Button size="sm" asChild>
                    <Link to={`/instructor/projects/${project.id}`}>Xem tổng quan</Link>
                  </Button>
                  <ActionMenu
                    label={`Thao tác khác với ${project.name}`}
                    actions={[
                      ...(project.status === 'ACTIVE'
                        ? [
                            { label: 'Sửa', onSelect: () => setFormFor(project) },
                            { label: 'Cài đặt', onSelect: () => setSettingsFor(project) },
                            {
                              label: 'Tạo Join Code mới',
                              onSelect: () => setNewCodeFor(project),
                            },
                            { label: 'Đóng Project', onSelect: () => setCloseTarget(project) },
                          ]
                        : []),
                      {
                        label: 'Xoá Project',
                        destructive: true,
                        onSelect: () => {
                          setConfirmationName('');
                          setDeleteProject(project);
                          setDeleteError(null);
                        },
                      },
                    ]}
                  />
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm">
                <ProjectSummary projectId={project.id} />
                {project.status === 'ACTIVE' && project.joinCode && (
                  <p className="flex items-center gap-2">
                    <span className="text-muted-foreground">Join Code</span>
                    <code className="rounded bg-muted px-2 py-0.5 font-semibold tracking-wider select-all">
                      {project.joinCode}
                    </code>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-primary"
                      onClick={() => void copyJoinCode(project.id, project.joinCode!)}
                    >
                      {copiedId === project.id ? 'Đã sao chép' : 'Sao chép'}
                    </Button>
                  </p>
                )}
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
              onChange={(event) => {
                setConfirmationName(event.target.value);
                setDeleteError(null);
              }}
              placeholder={deleteProject?.name}
              aria-label="Tên Project để xác nhận"
            />
            {deleteError && (
              <p role="alert" className="text-sm text-danger-fg">
                {deleteError}
              </p>
            )}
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

// ponytail: one report call per Project; add counts to GET /projects if an Instructor has dozens.
function ProjectSummary({ projectId }: { projectId: string }) {
  const [report, setReport] = useState<ProjectReport | null>(null);
  useEffect(() => {
    let active = true;
    getProjectReport(projectId)
      .then((r) => active && setReport(r))
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [projectId]);

  if (!report) return <span />;
  const students = report.groups.reduce((n, g) => n + g.members.length, 0);
  const flags = report.groups.reduce((n, g) => n + countOpenFlags(g), 0);
  return (
    <p className="text-secondary-foreground">
      {report.groups.length} Group · {students} Student ·{' '}
      {!report.analysisRun ? (
        'Chưa phân tích'
      ) : flags > 0 ? (
        <Link
          to={`/instructor/projects/${projectId}/flags`}
          className="font-medium text-warning-fg hover:underline"
        >
          {flags} cờ đang mở
        </Link>
      ) : (
        'Không có cờ đang mở'
      )}
    </p>
  );
}
