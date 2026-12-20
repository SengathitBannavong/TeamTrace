import { useEffect, useState, type FormEvent } from 'react';
import { ApiError } from '@/api/client';
import { projectApi, type CoInstructor, type IndicatorWeights } from '@/api/projects';
import { useAuth } from '@/auth/AuthContext';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { INDICATOR_CODES, validateSettings, weightTotal, type SettingsForm } from '@/lib/project';
import { INDICATORS } from '@/lib/report';

type Notice = { ok: boolean; text: string };

function explain(err: unknown): string {
  if (!(err instanceof ApiError)) return 'Không thể kết nối máy chủ. Vui lòng thử lại.';
  switch (err.details.reason) {
    case 'PROJECT_CLOSED':
      return 'Project đã đóng nên không thể sửa.';
    case 'ALREADY_PROJECT_INSTRUCTOR':
      return 'Giảng viên này đã phụ trách Project.';
    case 'LAST_INSTRUCTOR':
      return 'Không thể gỡ giảng viên cuối cùng.';
  }
  return 'Thao tác chưa thành công. Vui lòng thử lại.';
}

function explainAdd(err: unknown): string {
  if (err instanceof ApiError && err.status === 404)
    return 'Không tìm thấy tài khoản với email này.';
  if (err instanceof ApiError && err.status === 400)
    return 'Email phải thuộc một tài khoản có vai trò Instructor.';
  return explain(err);
}

// US-07 weights and flag threshold, US-08 co-Instructors.
export function ProjectSettingsDialog({
  projectId,
  onClose,
}: {
  projectId: string;
  onClose: () => void;
}) {
  const { user } = useAuth();
  const [form, setForm] = useState<SettingsForm | null>(null);
  const [instructors, setInstructors] = useState<CoInstructor[]>([]);
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [settingsNotice, setSettingsNotice] = useState<Notice | null>(null);
  const [staffNotice, setStaffNotice] = useState<Notice | null>(null);

  useEffect(() => {
    let active = true;
    projectApi
      .get(projectId)
      .then(({ project }) => {
        if (!active) return;
        const entries = INDICATOR_CODES.map((code) => [code, String(project.weights?.[code] ?? 0)]);
        setForm({ ...Object.fromEntries(entries), k: String(project.flagThresholdK ?? '') });
        setInstructors(project.instructors ?? []);
      })
      .catch(() => active && setLoadError(true));
    return () => {
      active = false;
    };
  }, [projectId]);

  async function saveSettings(event: FormEvent) {
    event.preventDefault();
    if (!form) return;
    const invalid = validateSettings(form);
    if (invalid) return setSettingsNotice({ ok: false, text: invalid });
    setBusy(true);
    try {
      const weights = Object.fromEntries(
        INDICATOR_CODES.map((code) => [code, Number(form[code])]),
      ) as IndicatorWeights;
      await projectApi.update(projectId, { weights, flagThresholdK: Number(form.k) });
      setSettingsNotice({ ok: true, text: 'Đã lưu. Lần phân tích tiếp theo dùng giá trị mới.' });
    } catch (err) {
      setSettingsNotice({ ok: false, text: explain(err) });
    } finally {
      setBusy(false);
    }
  }

  async function addInstructor(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      const { instructor } = await projectApi.addInstructor(projectId, email.trim());
      setInstructors((current) => [...current, instructor]);
      setEmail('');
      setStaffNotice({ ok: true, text: `Đã thêm ${instructor.name}.` });
    } catch (err) {
      setStaffNotice({ ok: false, text: explainAdd(err) });
    } finally {
      setBusy(false);
    }
  }

  async function removeInstructor(instructor: CoInstructor) {
    setBusy(true);
    try {
      await projectApi.removeInstructor(projectId, instructor.id);
      setInstructors((current) => current.filter((item) => item.id !== instructor.id));
      setStaffNotice({ ok: true, text: `Đã gỡ ${instructor.name}.` });
    } catch (err) {
      setStaffNotice({ ok: false, text: explain(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Cài đặt Project</DialogTitle>
          <DialogDescription>
            Trọng số Indicator, ngưỡng gắn cờ và giảng viên đồng phụ trách.
          </DialogDescription>
        </DialogHeader>
        {loadError && (
          <p role="alert" className="text-sm text-danger-fg">
            Không tải được cài đặt của Project.
          </p>
        )}
        {!form && !loadError && <p className="text-sm">Đang tải…</p>}
        {form && (
          <>
            <form onSubmit={(e) => void saveSettings(e)} className="space-y-3" noValidate>
              <h3 className="text-sm font-semibold">Trọng số Indicator (%)</h3>
              <div className="grid gap-3 sm:grid-cols-2">
                {INDICATORS.map(({ key, label }) => (
                  <div key={key} className="flex items-center justify-between gap-2">
                    <Label htmlFor={key}>{label}</Label>
                    <Input
                      id={key}
                      className="w-20 text-right"
                      inputMode="numeric"
                      maxLength={3}
                      value={form[key]}
                      onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                    />
                  </div>
                ))}
              </div>
              <p className="text-sm text-muted-foreground">Tổng: {weightTotal(form) || 0}%</p>
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="k">Ngưỡng gắn cờ (0.1–0.9 × Fair Share)</Label>
                <Input
                  id="k"
                  type="number"
                  min={0.1}
                  max={0.9}
                  step={0.05}
                  className="w-24 text-right"
                  value={form.k}
                  onChange={(e) => setForm({ ...form, k: e.target.value })}
                />
              </div>
              <NoticeLine notice={settingsNotice} />
              <div className="flex justify-end">
                <Button type="submit" disabled={busy}>
                  Lưu cài đặt
                </Button>
              </div>
            </form>

            <section className="space-y-3 border-t pt-4">
              <h3 className="text-sm font-semibold">Giảng viên phụ trách</h3>
              <ul className="space-y-2">
                {instructors.map((instructor) => (
                  <li key={instructor.id} className="flex items-center justify-between gap-2">
                    <span className="min-w-0 text-sm">
                      {instructor.name}
                      <span className="block truncate text-xs text-muted-foreground">
                        {instructor.email}
                      </span>
                    </span>
                    {instructor.id === user?.id ? (
                      <span className="text-xs text-muted-foreground">Bạn</span>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        aria-label={`Gỡ ${instructor.name}`}
                        onClick={() => void removeInstructor(instructor)}
                      >
                        Gỡ
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
              <form onSubmit={(e) => void addInstructor(e)} className="flex gap-2">
                <Input
                  type="email"
                  required
                  aria-label="Email giảng viên"
                  placeholder="Email giảng viên"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <Button type="submit" variant="outline" disabled={busy}>
                  Thêm
                </Button>
              </form>
              <NoticeLine notice={staffNotice} />
            </section>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}

function NoticeLine({ notice }: { notice: Notice | null }) {
  if (!notice) return null;
  return (
    <p
      role={notice.ok ? 'status' : 'alert'}
      className={notice.ok ? 'text-sm text-muted-foreground' : 'text-sm text-danger-fg'}
    >
      {notice.text}
    </p>
  );
}
