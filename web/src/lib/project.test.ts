import { describe, expect, it } from 'vitest';
import type { NewProjectInput, StudentProject } from '@/api/projects';
import {
  currentTerm,
  sectionProjects,
  termLabel,
  validateProjectForm,
  validateSettings,
} from './project';

const project = (overrides: Partial<StudentProject>): StudentProject => ({
  id: 'p',
  name: 'Project',
  term: '20261',
  courseCode: 'IT4490',
  classCode: '157240',
  startDate: '2026-09-07',
  endDate: '2026-12-20',
  closesAt: '2027-01-19',
  status: 'ACTIVE',
  groupingLocked: false,
  minGroupSize: 3,
  maxGroupSize: 5,
  ...overrides,
});

const form: NewProjectInput = {
  minGroupSize: 3,
  maxGroupSize: 5,
  name: 'IT4490 Group project',
  term: '20261',
  courseCode: 'IT4490',
  classCode: '157240',
  startDate: '2026-09-07',
  endDate: '2026-12-20',
};

describe('sectionProjects', () => {
  it('splits active and archived Projects and groups each by Term, newest first', () => {
    const sections = sectionProjects([
      project({ id: 'a', term: '20252' }),
      project({ id: 'b', term: '20261' }),
      project({ id: 'c', term: '20252' }),
      project({ id: 'd', term: '20251', status: 'CLOSED' }),
    ]);

    expect(sections.active.map((g) => [g.term, g.projects.map((p) => p.id)])).toEqual([
      ['20261', ['b']],
      ['20252', ['a', 'c']],
    ]);
    expect(sections.archived.map((g) => g.term)).toEqual(['20251']);
  });

  it('returns empty sections for no Projects', () => {
    expect(sectionProjects([])).toEqual({ active: [], archived: [] });
  });
});

describe('termLabel', () => {
  it('reads YYYYS as a term of a school year', () => {
    expect(termLabel('20261')).toBe('Học kỳ 1 (2026–2027)');
    expect(termLabel('20253')).toBe('Học kỳ 3 (2025–2026)');
  });
});

describe('validateProjectForm', () => {
  it('accepts a valid form, with a lower-case Course Code', () => {
    expect(validateProjectForm({ ...form, courseCode: 'it4490' })).toEqual({});
  });

  it.each([
    ['term', { term: '20264' }],
    ['term', { term: '2026' }],
    ['courseCode', { courseCode: 'I' }],
    ['courseCode', { courseCode: 'IT-4490' }],
    ['classCode', { classCode: '' }],
    ['classCode', { classCode: '1'.repeat(21) }],
    ['name', { name: 'ab' }],
    ['endDate', { endDate: '2026-09-07' }],
    ['minGroupSize', { minGroupSize: 0 }],
    ['maxGroupSize', { maxGroupSize: 11 }],
    ['maxGroupSize', { minGroupSize: 5, maxGroupSize: 4 }],
  ])('flags %s for %o', (field, overrides) => {
    expect(validateProjectForm({ ...form, ...overrides })).toHaveProperty(field);
  });
});

describe('currentTerm', () => {
  it('maps the month to the term of the school year', () => {
    expect(currentTerm(new Date(2026, 11, 18))).toBe('20261');
    expect(currentTerm(new Date(2026, 7, 1))).toBe('20261');
    expect(currentTerm(new Date(2027, 0, 5))).toBe('20262');
    expect(currentTerm(new Date(2027, 5, 20))).toBe('20263');
  });
});

describe('validateSettings', () => {
  const settings = { I1: '25', I2: '15', I3: '15', I4: '15', I5: '10', I6: '20', k: '0.5' };

  it('accepts the BR-20 defaults', () => {
    expect(validateSettings(settings)).toBeNull();
  });

  it.each([
    [{ I1: '30' }, '105%'],
    [{ I1: '' }, 'số nguyên'],
    [{ I1: '25.5' }, 'số nguyên'],
    [{ I1: '-5', I2: '45' }, 'số nguyên'],
    [{ k: '' }, 'Ngưỡng'],
    [{ k: '1' }, 'Ngưỡng'],
  ])('rejects %o', (overrides, message) => {
    expect(validateSettings({ ...settings, ...overrides })).toContain(message);
  });
});
