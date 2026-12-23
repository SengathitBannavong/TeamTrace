import { describe, expect, it } from 'vitest';
import { errorMessage } from '@/api/errorMessage';
import { ApiError } from '@/api/client';
import type { Task } from '@/api/task';
import {
  actionsFor,
  canManage,
  dayOfDeadline,
  deadlineFromDay,
  describeHistory,
  isValidReturnReason,
  explainTaskError,
  filterTasks,
  isOverdue,
  taskCode,
  tasksByStatus,
  validateTaskForm,
  type TaskForm,
} from './task';

const form = (overrides: Partial<TaskForm> = {}): TaskForm => ({
  title: 'Viết API',
  description: '',
  day: '2026-10-15',
  complexityPoints: 3,
  assigneeMemberId: 'm1',
  ...overrides,
});

describe('deadline day', () => {
  it('sends the end of the chosen day in Vietnam time', () => {
    expect(deadlineFromDay('2026-10-15')).toBe('2026-10-15T23:59:59+07:00');
  });
});

describe('validateTaskForm', () => {
  it('accepts a complete form', () => {
    expect(validateTaskForm(form())).toEqual({});
  });

  it('requires title length, deadline, points and assignee', () => {
    expect(
      validateTaskForm(
        form({ title: ' ab ', day: '', complexityPoints: null, assigneeMemberId: '' }),
      ),
    ).toEqual({
      title: expect.any(String),
      day: expect.any(String),
      complexityPoints: expect.any(String),
      assigneeMemberId: expect.any(String),
    });
    expect(validateTaskForm(form({ description: 'x'.repeat(5001) }))).toHaveProperty('description');
  });
});

describe('explainTaskError', () => {
  it('explains the field the server refused', () => {
    const err = new ApiError(400, 'VALIDATION_ERROR', 'bad', {
      fields: [{ path: ['deadline'], message: 'x' }],
    });
    expect(explainTaskError(err)).toContain('thời gian của Project');
  });

  it('keeps the wait-a-minute text for too many AI suggestions', () => {
    const text = errorMessage('RATE_LIMITED');
    expect(explainTaskError(new ApiError(429, 'RATE_LIMITED', text))).toBe(text);
    expect(text).toContain('một phút');
  });

  it('explains permission and closed Project errors', () => {
    expect(explainTaskError(new ApiError(403, 'FORBIDDEN', 'x'))).toContain('không có quyền');
    expect(
      explainTaskError(new ApiError(409, 'CONFLICT', 'x', { reason: 'PROJECT_CLOSED' })),
    ).toContain('Project đã đóng');
    expect(explainTaskError(new Error('network'))).toContain('Không kết nối');
    expect(explainTaskError(new ApiError(409, 'CONFLICT', 'x', { reason: 'TASK_DONE' }))).toContain(
      'đã Done',
    );
  });
});

const task = (overrides: Partial<Task> = {}): Task => ({
  id: 'abcd1234-0000-0000-0000-000000000000',
  groupId: 'g1',
  title: 'Viết API',
  description: null,
  deadline: '2026-10-15T16:59:59.000Z',
  complexityPoints: 3,
  status: 'TODO',
  doneAt: null,
  createdAt: '2026-10-01T00:00:00.000Z',
  assignee: { memberId: 'm1', userId: 'u1', name: 'Mai' },
  ...overrides,
});

describe('board helpers', () => {
  it('puts each Task in the column of its status', () => {
    const columns = tasksByStatus([
      task({ id: 'a', status: 'TODO' }),
      task({ id: 'b', status: 'IN_REVIEW' }),
      task({ id: 'c', status: 'TODO' }),
    ]);
    expect(columns.TODO.map((t) => t.id)).toEqual(['a', 'c']);
    expect(columns.IN_PROGRESS).toEqual([]);
    expect(columns.IN_REVIEW.map((t) => t.id)).toEqual(['b']);
    expect(columns.DONE).toEqual([]);
  });

  it('marks a Task overdue only when the deadline passed and it is not Done', () => {
    const after = new Date('2026-10-16T00:00:00Z');
    const before = new Date('2026-10-15T00:00:00Z');
    expect(isOverdue(task(), after)).toBe(true);
    expect(isOverdue(task({ status: 'IN_REVIEW' }), after)).toBe(true);
    expect(isOverdue(task(), before)).toBe(false);
    expect(isOverdue(task({ status: 'DONE' }), after)).toBe(false);
  });

  it('gives each card a short code', () => {
    expect(taskCode(task())).toBe('T-ABCD');
  });
});

describe('actionsFor', () => {
  const members = [
    { memberId: 'm0', userId: 'u0', name: 'Leader', isLeader: true },
    { memberId: 'm1', userId: 'u1', name: 'Mai', isLeader: false },
    { memberId: 'm2', userId: 'u2', name: 'Nam', isLeader: false },
  ];
  const as = (role: 'LEADER' | 'MEMBER' | 'INSTRUCTOR', memberId: string | null) => ({
    viewer: { role, memberId },
    members,
  });
  const assignee = as('MEMBER', 'm1');
  const leader = as('LEADER', 'm0');
  const otherMember = as('MEMBER', 'm2');
  const instructor = as('INSTRUCTOR', null);
  const leadersTask = (status: Task['status']) =>
    task({ status, assignee: { memberId: 'm0', userId: 'u0', name: 'Leader' } });

  it('shows Start on To Do and Submit on In Progress to the assignee only', () => {
    expect(actionsFor(task({ status: 'TODO' }), assignee)).toEqual(['start']);
    expect(actionsFor(task({ status: 'IN_PROGRESS' }), assignee)).toEqual(['submit']);
    expect(actionsFor(task({ status: 'IN_REVIEW' }), assignee)).toEqual([]);
    expect(actionsFor(task({ status: 'DONE' }), assignee)).toEqual([]);
  });

  it('shows nothing to someone who is not the assignee before review', () => {
    expect(actionsFor(task({ status: 'TODO' }), leader)).toEqual([]);
    expect(actionsFor(task({ status: 'IN_PROGRESS' }), otherMember)).toEqual([]);
  });

  it('shows Confirm and Return on a Task in review to the Leader', () => {
    expect(actionsFor(task({ status: 'IN_REVIEW' }), leader)).toEqual(['confirm', 'return']);
    expect(actionsFor(task({ status: 'IN_REVIEW' }), otherMember)).toEqual([]);
    expect(actionsFor(task({ status: 'DONE' }), leader)).toEqual([]);
  });

  it("shows Confirm and Return on the Leader's own Task to the other members, not the Leader", () => {
    expect(actionsFor(leadersTask('IN_REVIEW'), otherMember)).toEqual(['confirm', 'return']);
    expect(actionsFor(leadersTask('IN_REVIEW'), leader)).toEqual([]);
  });

  it('never shows buttons to an Instructor', () => {
    for (const status of ['TODO', 'IN_PROGRESS', 'IN_REVIEW', 'DONE'] as const) {
      expect(actionsFor(task({ status }), instructor)).toEqual([]);
      expect(actionsFor(leadersTask(status), instructor)).toEqual([]);
    }
  });

  it('needs a return reason of 5 to 500 characters', () => {
    expect(isValidReturnReason('abcd')).toBe(false);
    expect(isValidReturnReason('  abcd  ')).toBe(false);
    expect(isValidReturnReason('abcde')).toBe(true);
    expect(isValidReturnReason('x'.repeat(500))).toBe(true);
    expect(isValidReturnReason('x'.repeat(501))).toBe(false);
  });

  it('explains a transition someone else already made', () => {
    expect(explainTaskError(new ApiError(409, 'INVALID_TRANSITION', 'x'))).toContain('tải lại');
  });
});

describe('editing', () => {
  it('reads the deadline back as the chosen day', () => {
    expect(dayOfDeadline('2026-10-15T16:59:59.000Z')).toBe('2026-10-15');
  });

  it('lets only the Leader manage a Task that is not Done', () => {
    const leader = { role: 'LEADER' as const, memberId: 'm0' };
    expect(canManage(task({ status: 'IN_REVIEW' }), leader)).toBe(true);
    expect(canManage(task({ status: 'DONE' }), leader)).toBe(false);
    expect(canManage(task(), { role: 'MEMBER', memberId: 'm1' })).toBe(false);
    expect(canManage(task(), { role: 'INSTRUCTOR', memberId: null })).toBe(false);
  });

  it('describes edits and status changes in the history', () => {
    const who = { actorId: 'u0', actorName: 'Leader', changedAt: '2026-10-12T03:00:00.000Z' };
    expect(
      describeHistory({
        ...who,
        kind: 'EDIT',
        changes: [
          { field: 'assignee', from: 'Mai', to: 'Nam' },
          { field: 'deadline', from: '2026-10-15T16:59:59.000Z', to: '2026-11-20T16:59:59.000Z' },
          { field: 'description' },
        ],
      }),
    ).toBe('Sửa Task — người thực hiện: Mai → Nam; hạn chót: 15/10/2026 → 20/11/2026; sửa mô tả');
    expect(
      describeHistory({
        ...who,
        kind: 'STATUS',
        fromStatus: 'IN_REVIEW',
        toStatus: 'IN_PROGRESS',
        reason: 'Thiếu test',
      }),
    ).toBe('In Review → In Progress. Lý do: Thiếu test');
  });
});

describe('board order and filter', () => {
  const at = (day: string) => `2026-10-${day}T16:59:59.000Z`;
  const who = (memberId: string) => ({ memberId, userId: memberId, name: memberId });

  it('puts the nearest deadline first, and the latest finished Task first in Done', () => {
    const columns = tasksByStatus([
      task({ id: 'late', status: 'TODO', deadline: at('20') }),
      task({ id: 'soon', status: 'TODO', deadline: at('10') }),
      task({ id: 'old', status: 'DONE', doneAt: at('01') }),
      task({ id: 'new', status: 'DONE', doneAt: at('09') }),
    ]);
    expect(columns.TODO.map((t) => t.id)).toEqual(['soon', 'late']);
    expect(columns.DONE.map((t) => t.id)).toEqual(['new', 'old']);
  });

  it('combines the person with "overdue only"', () => {
    const tasks = [
      task({ id: 'a-late', status: 'TODO', deadline: at('10'), assignee: who('a') }),
      task({ id: 'a-ok', status: 'TODO', deadline: at('20'), assignee: who('a') }),
      task({ id: 'b-late', status: 'TODO', deadline: at('10'), assignee: who('b') }),
      task({ id: 'nobody', status: 'TODO', deadline: at('20'), assignee: null }),
    ];
    const ids = (memberId: string, overdueOnly: boolean) =>
      filterTasks(tasks, { memberId, overdueOnly }, new Date(at('15'))).map((t) => t.id);
    expect(ids('', false)).toHaveLength(4);
    expect(ids('a', false)).toEqual(['a-late', 'a-ok']);
    expect(ids('', true)).toEqual(['a-late', 'b-late']);
    expect(ids('a', true)).toEqual(['a-late']);
  });
});
