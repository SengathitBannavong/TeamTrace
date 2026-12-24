import { useState, type FormEvent, type ReactNode } from 'react';
import { ApiError } from '@/api/client';
import { projectApi, type NewProjectInput, type StudentProject } from '@/api/projects';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { currentTerm, validateProjectForm, type ProjectFormErrors } from '@/lib/project';

type Props = {
  // Without a Project the dialog creates one; with one it edits Term, codes and end date.
  project?: StudentProject;
  onClose: () => void;
  onSaved: (project: StudentProject) => void;
};

const EMPTY: NewProjectInput = {
  name: '',
  term: '',
  courseCode: '',
  classCode: '',
  startDate: '',
  endDate: '',
  // Same defaults as the server.
  minGroupSize: 3,
  maxGroupSize: 5,
};

export function ProjectFormDialog({ project, onClose, onSaved }: Props) {
  const editing = project !== undefined;
  const [form, setForm] = useState<NewProjectInput>(() =>
    project ? { ...EMPTY, ...project } : { ...EMPTY, term: currentTerm(new Date()) },
  );
  const [errors, setErrors] = useState<ProjectFormErrors>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const set = (field: keyof NewProjectInput) => (value: string | number) =>
    setForm((current) => ({ ...current, [field]: value }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const found = validateProjectForm(form);
    setErrors(found);
    setServerError(null);
    if (Object.keys(found).length > 0) return;
    const codes = {
      term: form.term.trim(),
      courseCode: form.courseCode.trim().toUpperCase(),
      classCode: form.classCode.trim(),
      endDate: form.endDate,
    };
    setSaving(true);
    try {
      const { project: saved } = editing
        ? await projectApi.update(project.id, codes)
        : await projectApi.create({
            ...codes,
            name: form.name.trim(),
            startDate: form.startDate,
            minGroupSize: form.minGroupSize,
            maxGroupSize: form.maxGroupSize,
          });
      onSaved(saved);
    } catch (err) {
      setServerError(
        err instanceof ApiError && err.status === 409
          ? 'Project đã đóng nên không thể sửa.'
          : err instanceof ApiError
            ? err.message
            : 'Không thể lưu Project.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent>
        <form onSubmit={(event) => void submit(event)} className="space-y-4" noValidate>
          <DialogHeader>
            <DialogTitle>{editing ? 'Sửa Project' : 'Tạo Project'}</DialogTitle>
            <DialogDescription>
              Project tự đóng 30 ngày sau ngày kết thúc; khi đó mọi dữ liệu chỉ còn xem được.
            </DialogDescription>
          </DialogHeader>
          <Field id="name" label="Tên Project" error={errors.name}>
            <Input
              id="name"
              value={form.name}
              disabled={editing}
              onChange={(e) => set('name')(e.target.value)}
            />
          </Field>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field id="term" label="Học kỳ" error={errors.term}>
              <Input
                id="term"
                placeholder="20261"
                inputMode="numeric"
                maxLength={5}
                value={form.term}
                onChange={(e) => set('term')(e.target.value)}
              />
            </Field>
            <Field id="courseCode" label="Mã học phần" error={errors.courseCode}>
              <Input
                id="courseCode"
                placeholder="IT4490"
                maxLength={20}
                value={form.courseCode}
                onChange={(e) => set('courseCode')(e.target.value)}
              />
            </Field>
            <Field id="classCode" label="Mã lớp" error={errors.classCode}>
              <Input
                id="classCode"
                placeholder="157240"
                maxLength={20}
                value={form.classCode}
                onChange={(e) => set('classCode')(e.target.value)}
              />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id="startDate" label="Ngày bắt đầu" error={errors.startDate}>
              <Input
                id="startDate"
                type="date"
                value={form.startDate}
                disabled={editing}
                onChange={(e) => set('startDate')(e.target.value)}
              />
            </Field>
            <Field id="endDate" label="Ngày kết thúc" error={errors.endDate}>
              <Input
                id="endDate"
                type="date"
                value={form.endDate}
                onChange={(e) => set('endDate')(e.target.value)}
              />
            </Field>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              id="minGroupSize"
              label="Số Student tối thiểu mỗi Group"
              error={errors.minGroupSize}
            >
              <Input
                id="minGroupSize"
                type="number"
                min={1}
                max={10}
                value={form.minGroupSize || ''}
                disabled={editing}
                onChange={(e) => set('minGroupSize')(Number(e.target.value))}
              />
            </Field>
            <Field
              id="maxGroupSize"
              label="Số Student tối đa mỗi Group"
              error={errors.maxGroupSize}
            >
              <Input
                id="maxGroupSize"
                type="number"
                min={1}
                max={10}
                value={form.maxGroupSize || ''}
                disabled={editing}
                onChange={(e) => set('maxGroupSize')(Number(e.target.value))}
              />
            </Field>
          </div>
          {serverError && (
            <p role="alert" className="text-sm text-danger-fg">
              {serverError}
            </p>
          )}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Huỷ
            </Button>
            <Button type="submit" disabled={saving}>
              {editing ? 'Lưu' : 'Tạo Project'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function Field({
  id,
  label,
  error,
  children,
}: {
  id: string;
  label: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error && <p className="text-xs text-danger-fg">{error}</p>}
    </div>
  );
}
