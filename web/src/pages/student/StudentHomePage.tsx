import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { ChevronDown, Plus } from 'lucide-react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { ApiError } from '@/api/client';
import { projectApi, type StudentProject } from '@/api/projects';
import { ProjectSectionList } from '@/components/ProjectSectionList';
import { useAuth } from '@/auth/AuthContext';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { formatDate } from '@/lib/date';

function joinError(err: unknown): string {
  if (!(err instanceof ApiError)) {
    return 'Không thể kết nối máy chủ. Hãy kiểm tra mạng và thử lại.';
  }
  if (err.details.reason === 'PROJECT_CLOSED') {
    return 'Project đã đóng nên không thể tham gia.';
  }
  if (err.details.reason === 'ALREADY_MEMBER') {
    return 'Bạn đã là thành viên của Project này.';
  }
  if (err.status === 404) return 'Không tìm thấy Project với Join Code này.';
  if (err.code === 'VALIDATION_ERROR') return 'Vui lòng nhập Join Code.';
  return 'Không thể tham gia Project. Hãy thử lại sau.';
}

// Landing page for this role after sign-in; the role's features replace it in later issues.
export function StudentHomePage() {
  const { user } = useAuth();
  const [projects, setProjects] = useState<StudentProject[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [projectsError, setProjectsError] = useState<string | null>(null);
  const [joinCode, setJoinCode] = useState('');
  const [noticeAccepted, setNoticeAccepted] = useState(false);
  const [joining, setJoining] = useState(false);
  const [joinErrorMessage, setJoinErrorMessage] = useState<string | null>(null);

  const refreshProjects = useCallback(
    () =>
      projectApi
        .listMine()
        .then(({ projects: listedProjects }) => setProjects(listedProjects))
        .catch(() => setProjectsError('Không thể tải danh sách Project. Hãy tải lại trang.'))
        .finally(() => setLoadingProjects(false)),
    [],
  );

  useEffect(() => {
    void refreshProjects();
  }, [refreshProjects]);

  async function onJoin(e: FormEvent) {
    e.preventDefault();
    setJoinErrorMessage(null);
    if (!joinCode.trim()) {
      setJoinErrorMessage('Vui lòng nhập Join Code.');
      return;
    }
    if (!noticeAccepted) {
      setJoinErrorMessage('Vui lòng xác nhận đã đọc thông báo dữ liệu trước khi tham gia.');
      return;
    }

    setJoining(true);
    try {
      const { project } = await projectApi.joinByCode(joinCode.trim(), noticeAccepted);
      setProjects((current) =>
        current.some((existing) => existing.id === project.id) ? current : [...current, project],
      );
      setProjectsError(null);
      setJoinCode('');
      setNoticeAccepted(false);
      toast.success(`Bạn đã tham gia Project “${project.name}”.`);
    } catch (err) {
      setJoinErrorMessage(joinError(err));
    } finally {
      setJoining(false);
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="mb-2 text-xl font-semibold">Trang sinh viên</h1>
        <p className="text-sm text-muted-foreground">Xin chào, {user?.name}.</p>
      </header>

      <section className="space-y-3">
        <h2 className="sr-only">Project của tôi</h2>
        {loadingProjects ? (
          <p className="text-sm text-muted-foreground">Đang tải danh sách Project…</p>
        ) : projectsError ? (
          <p role="alert" className="text-sm text-danger-fg">
            {projectsError}
          </p>
        ) : projects.length === 0 ? (
          <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
            Bạn chưa tham gia Project nào.
          </p>
        ) : (
          <ProjectSectionList
            projects={projects}
            renderItem={(project) => (
              <li key={project.id}>
                <Link
                  to={`/student/projects/${project.id}/groups`}
                  className="block rounded-xl border bg-card p-4 hover:bg-muted"
                >
                  <h3 className="font-semibold wrap-anywhere">{project.name}</h3>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {project.courseCode} · Lớp {project.classCode} · {formatDate(project.startDate)}{' '}
                    – {formatDate(project.endDate)}
                  </p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {project.status === 'ACTIVE' ? 'Đang hoạt động' : 'Đã đóng · chỉ xem'}
                  </p>
                </Link>
              </li>
            )}
          />
        )}
      </section>

      {/* Joining is rare once a Student has a Project, so the form is folded away then. */}
      {!loadingProjects && (
        <details
          className="group rounded-xl border-2 border-dashed border-input transition-colors open:border open:border-solid open:border-border open:bg-card not-open:hover:border-primary not-open:hover:bg-accent"
          open={projects.length === 0}
        >
          <summary className="flex cursor-pointer list-none items-center gap-3 rounded-xl p-4 outline-none focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-accent text-primary">
              <Plus aria-hidden className="size-5" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-semibold text-primary">
                {projects.length === 0
                  ? 'Tham gia Project bằng Join Code'
                  : 'Tham gia Project khác'}
              </span>
              <span className="block text-sm text-muted-foreground">
                Nhập mã do Giảng viên cung cấp.
              </span>
            </span>
            <ChevronDown
              aria-hidden
              className="size-4 text-muted-foreground transition-transform group-open:rotate-180"
            />
          </summary>
          <div className="space-y-4 px-4 pb-4">
            <div className="space-y-2 rounded-md bg-muted p-4 text-sm">
              <h3 className="font-semibold">Thông báo thu thập và sử dụng dữ liệu</h3>
              <p>
                TeamTrace thu thập dữ liệu Task, hoạt động GitHub (commit, pull request và review;
                chỉ metadata, không lưu mã nguồn) và Peer Review để tính các Indicator, Contribution
                Score và hỗ trợ Giảng viên đánh giá công bằng.
              </p>
              <p>
                Giảng viên của Project xem được báo cáo đóng góp. Bạn xem được các Indicator,
                Contribution Score và Contribution Flag của chính mình. Group Leader không xem được
                Contribution Score, Contribution Flag hoặc Peer Review của thành viên khác.
                Contribution Flag chỉ là tín hiệu để Giảng viên xem xét, không phải kết luận tự
                động.
              </p>
            </div>
            <form className="space-y-3" onSubmit={onJoin}>
              <label className="block space-y-1 text-sm">
                <span>Join Code</span>
                <Input
                  autoComplete="off"
                  value={joinCode}
                  onChange={(e) => setJoinCode(e.target.value)}
                  placeholder="Ví dụ: ABCD1234"
                  aria-invalid={Boolean(joinErrorMessage)}
                  aria-required="true"
                />
              </label>
              <label className="flex items-start gap-2 text-sm">
                <input
                  className="mt-1"
                  type="checkbox"
                  checked={noticeAccepted}
                  onChange={(e) => setNoticeAccepted(e.target.checked)}
                />
                <span>Tôi đã đọc và đồng ý với thông báo thu thập và sử dụng dữ liệu ở trên.</span>
              </label>
              {joinErrorMessage && (
                <p
                  role="alert"
                  className="rounded-md bg-danger-bg px-3 py-2 text-sm text-danger-fg"
                >
                  {joinErrorMessage}
                </p>
              )}
              <Button type="submit" disabled={joining}>
                {joining ? 'Đang tham gia…' : 'Tham gia Project'}
              </Button>
            </form>
          </div>
        </details>
      )}
    </div>
  );
}
