import type { NewProjectInput, StudentProject } from '@/api/projects';
import { formatDate } from './date';

/** The facts in the head of a Project page, for both roles. */
export const projectFacts = (project: StudentProject) => [
  { label: 'Học phần', value: project.courseCode },
  { label: 'Lớp', value: project.classCode },
  { label: 'Học kỳ', value: project.term },
  {
    label: 'Thời gian',
    value: `${formatDate(project.startDate)} – ${formatDate(project.endDate)}`,
  },
  {
    label: 'Trạng thái',
    value: project.status === 'CLOSED' ? 'Đã đóng, chỉ xem' : 'Đang hoạt động',
  },
];

export type TermGroup = { term: string; projects: StudentProject[] };
export type ProjectSections = { active: TermGroup[]; archived: TermGroup[] };

// FR46: "Đang diễn ra" and "Lưu trữ", each grouped by Term with the newest Term first.
export function sectionProjects(projects: StudentProject[]): ProjectSections {
  return {
    active: groupByTerm(projects.filter((p) => p.status === 'ACTIVE')),
    archived: groupByTerm(projects.filter((p) => p.status === 'CLOSED')),
  };
}

function groupByTerm(projects: StudentProject[]): TermGroup[] {
  const byTerm = new Map<string, StudentProject[]>();
  for (const project of projects) {
    byTerm.set(project.term, [...(byTerm.get(project.term) ?? []), project]);
  }
  return [...byTerm.entries()]
    .sort(([a], [b]) => b.localeCompare(a))
    .map(([term, items]) => ({ term, projects: items }));
}

// 20261 → "Học kỳ 1 (2026–2027)": the school year starts in the Term's year.
export function termLabel(term: string): string {
  const m = /^(\d{4})([1-3])$/.exec(term);
  if (!m) return term;
  const year = Number(m[1]);
  return `Học kỳ ${m[2]} (${year}–${year + 1})`;
}

// UC04: the create form starts on the current Term. Term 1 from August, 2 from January, 3 from June.
export function currentTerm(today: Date): string {
  const year = today.getFullYear();
  const month = today.getMonth() + 1;
  if (month >= 8) return `${year}1`;
  return month >= 6 ? `${year - 1}3` : `${year - 1}2`;
}

export type ProjectFormErrors = Partial<Record<keyof NewProjectInput, string>>;

// Same rules as POST /projects, so most mistakes show before the request.
export function validateProjectForm(form: NewProjectInput): ProjectFormErrors {
  const errors: ProjectFormErrors = {};
  const name = form.name.trim();
  if (name.length < 3 || name.length > 100) errors.name = 'Tên Project dài 3–100 ký tự.';
  if (!/^\d{4}[1-3]$/.test(form.term.trim())) {
    errors.term = 'Học kỳ có dạng YYYYS, S từ 1 đến 3 (ví dụ 20261).';
  }
  if (!/^[A-Z0-9]{2,20}$/.test(form.courseCode.trim().toUpperCase())) {
    errors.courseCode = 'Mã học phần gồm 2–20 chữ hoặc số (ví dụ IT4490).';
  }
  if (!/^[A-Za-z0-9]{1,20}$/.test(form.classCode.trim())) {
    errors.classCode = 'Mã lớp gồm 1–20 chữ hoặc số (ví dụ 157240).';
  }
  if (!form.startDate) errors.startDate = 'Chọn ngày bắt đầu.';
  if (!form.endDate) errors.endDate = 'Chọn ngày kết thúc.';
  else if (form.startDate && form.endDate <= form.startDate) {
    errors.endDate = 'Ngày kết thúc phải sau ngày bắt đầu.';
  }
  const { minGroupSize: min, maxGroupSize: max } = form;
  const size = (n: number) => Number.isInteger(n) && n >= 1 && n <= 10;
  if (!size(min)) errors.minGroupSize = 'Số thành viên từ 1 đến 10.';
  if (!size(max)) errors.maxGroupSize = 'Số thành viên từ 1 đến 10.';
  else if (min > max) errors.maxGroupSize = 'Tối đa phải lớn hơn hoặc bằng tối thiểu.';
  return errors;
}

export const INDICATOR_CODES = ['I1', 'I2', 'I3', 'I4', 'I5', 'I6'] as const;
export type SettingsForm = Record<(typeof INDICATOR_CODES)[number] | 'k', string>;

export const weightTotal = (form: SettingsForm): number =>
  INDICATOR_CODES.reduce((sum, code) => sum + Number(form[code]), 0);

// Same rules as PATCH /projects/:projectId (US-07, BR-16, BR-17). Returns null when valid.
export function validateSettings(form: SettingsForm): string | null {
  const whole = INDICATOR_CODES.every((code) => /^\d{1,3}$/.test(form[code].trim()));
  if (!whole) return 'Mỗi trọng số là số nguyên từ 0 đến 100.';
  const total = weightTotal(form);
  if (total !== 100) return `Tổng trọng số phải bằng 100% (hiện là ${total}%).`;
  const k = Number(form.k);
  if (form.k.trim() === '' || !(k >= 0.1 && k <= 0.9)) return 'Ngưỡng gắn cờ từ 0,1 đến 0,9.';
  return null;
}
