import { describe, expect, it } from 'vitest';
import { ApiError } from '@/api/client';
import type { Task } from '@/api/task';
import {
  actionsFor,
  deadlineFromDay,
  explainTaskError,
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

  it('explains permission and closed Project errors', () => {
    expect(explainTaskError(new ApiError(403, 'FORBIDDEN', 'x'))).toContain('không có quyền');
    expect(
      explainTaskError(new ApiError(409, 'CONFLICT', 'x', { reason: 'PROJECT_CLOSED' })),
    ).toContain('Project đã đóng');
    expect(explainTaskError(new Error('network'))).toContain('Không kết nối');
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
  const assignee = { role: 'MEMBER' as const, memberId: 'm1' };
  const leader = { role: 'LEADER' as const, memberId: 'm0' };
  const instructor = { role: 'INSTRUCTOR' as const, memberId: null };

  it('shows Start on To Do and Submit on In Progress to the assignee only', () => {
    expect(actionsFor(task({ status: 'TODO' }), assignee)).toEqual(['start']);
    expect(actionsFor(task({ status: 'IN_PROGRESS' }), assignee)).toEqual(['submit']);
    expect(actionsFor(task({ status: 'IN_REVIEW' }), assignee)).toEqual([]);
    expect(actionsFor(task({ status: 'DONE' }), assignee)).toEqual([]);
  });

  it('shows nothing to someone who is not the assignee', () => {
    expect(actionsFor(task({ status: 'TODO' }), leader)).toEqual([]);
    expect(actionsFor(task({ status: 'TODO' }), instructor)).toEqual([]);
  });

  it('explains a transition someone else already made', () => {
    expect(explainTaskError(new ApiError(409, 'INVALID_TRANSITION', 'x'))).toContain('tải lại');
  });
});
