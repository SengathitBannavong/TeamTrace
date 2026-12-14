import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '@/api/client';
import { feedbackApi, type FeedbackRecipientGroup, type InstructorFeedback } from '@/api/feedback';
import { projectApi, type StudentProject } from '@/api/projects';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';

export function InstructorFeedbackPage() {
  const [projects, setProjects] = useState<StudentProject[]>([]);
  const [projectId, setProjectId] = useState('');
  const [recipientsProjectId, setRecipientsProjectId] = useState('');
  const [groups, setGroups] = useState<FeedbackRecipientGroup[]>([]);
  const [groupId, setGroupId] = useState('');
  const [studentId, setStudentId] = useState('');
  const [content, setContent] = useState('');
  const [feedback, setFeedback] = useState<InstructorFeedback[]>([]);
  const [feedbackGroupId, setFeedbackGroupId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    let active = true;
    void projectApi
      .listMine()
      .then(({ projects: listedProjects }) => {
        if (!active) return;
        setProjects(listedProjects);
        setProjectId(listedProjects[0]?.id ?? '');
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

  useEffect(() => {
    let active = true;
    if (!projectId) return;
    void feedbackApi
      .listRecipients(projectId)
      .then(({ groups: listedGroups }) => {
        if (!active) return;
        setGroups(listedGroups);
        setGroupId(listedGroups[0]?.id ?? '');
        setRecipientsProjectId(projectId);
        setError(null);
      })
      .catch((err: unknown) => {
        if (active) {
          setError(err instanceof ApiError ? err.message : 'Không thể tải danh sách Group.');
        }
      });
    return () => {
      active = false;
    };
  }, [projectId]);

  useEffect(() => {
    let active = true;
    if (!groupId) return;
    void feedbackApi
      .listForGroup(groupId)
      .then(({ feedback: listedFeedback }) => {
        if (active) {
          setFeedback(listedFeedback);
          setFeedbackGroupId(groupId);
        }
      })
      .catch(() => {
        if (active) setError('Không thể tải nhận xét của Group.');
      });
    return () => {
      active = false;
    };
  }, [groupId]);

  const currentGroups = recipientsProjectId === projectId ? groups : [];
  const selectedGroup = currentGroups.find((group) => group.id === groupId);
  const currentFeedback =
    recipientsProjectId === projectId && feedbackGroupId === groupId ? feedback : [];

  async function sendFeedback(event: FormEvent) {
    event.preventDefault();
    if (!groupId) return;
    setSending(true);
    setError(null);
    try {
      await feedbackApi.send(groupId, content, studentId || undefined);
      const { feedback: listedFeedback } = await feedbackApi.listForGroup(groupId);
      setFeedback(listedFeedback);
      setContent('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Không thể gửi nhận xét.');
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-6">
      <header>
        <h1 className="text-xl font-semibold">Gửi nhận xét</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Chọn Project, Group và người nhận để định hướng công việc.
        </p>
      </header>

      {error && (
        <p role="alert" className="rounded-md bg-danger-bg p-3 text-sm text-danger-fg">
          {error}
        </p>
      )}

      {loading ? (
        <p className="text-sm text-muted-foreground">Đang tải Project…</p>
      ) : projects.length === 0 ? (
        <p className="rounded-lg border border-dashed p-6 text-sm text-muted-foreground">
          Bạn chưa có Project nào.
        </p>
      ) : (
        <>
          <form
            onSubmit={(event) => void sendFeedback(event)}
            className="space-y-4 rounded-lg border p-4"
          >
            <label className="block space-y-1 text-sm">
              <span>Project</span>
              <select
                className="w-full rounded-md border bg-background px-3 py-2"
                value={projectId}
                onChange={(event) => setProjectId(event.target.value)}
              >
                {projects.map((project) => (
                  <option key={project.id} value={project.id}>
                    {project.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 text-sm">
              <span>Group</span>
              <select
                className="w-full rounded-md border bg-background px-3 py-2"
                value={groupId}
                onChange={(event) => {
                  setGroupId(event.target.value);
                  setStudentId('');
                }}
                disabled={currentGroups.length === 0}
              >
                {currentGroups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 text-sm">
              <span>Người nhận</span>
              <select
                className="w-full rounded-md border bg-background px-3 py-2"
                value={studentId}
                onChange={(event) => setStudentId(event.target.value)}
                disabled={!selectedGroup}
              >
                <option value="">Toàn bộ Group</option>
                {selectedGroup?.students.map((student) => (
                  <option key={student.id} value={student.id}>
                    {student.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 text-sm">
              <span>Nhận xét</span>
              <Textarea
                required
                minLength={1}
                maxLength={2000}
                value={content}
                onChange={(event) => setContent(event.target.value)}
                placeholder="Nhập nhận xét (tối đa 2000 ký tự)"
                disabled={!selectedGroup}
              />
            </label>
            <Button type="submit" disabled={!selectedGroup || !content.trim() || sending}>
              {sending ? 'Đang gửi…' : 'Gửi nhận xét'}
            </Button>
          </form>

          <section className="space-y-3">
            <h2 className="text-lg font-semibold">Nhận xét đã gửi</h2>
            {currentFeedback.length === 0 ? (
              <p className="text-sm text-muted-foreground">Group này chưa có nhận xét.</p>
            ) : (
              <ul className="space-y-3">
                {currentFeedback.map((item) => (
                  <li key={item.id} className="space-y-1 rounded-lg border p-4">
                    <p className="text-sm">{item.content}</p>
                    <p className="text-xs text-muted-foreground">
                      {item.studentName
                        ? `Gửi riêng tới ${item.studentName}`
                        : 'Gửi tới toàn Group'}{' '}
                      · {new Date(item.createdAt).toLocaleDateString('vi-VN')}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}
