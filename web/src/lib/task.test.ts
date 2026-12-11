import { describe, expect, it } from 'vitest';
import { ApiError } from '@/api/client';
import { deadlineFromDay, explainTaskError, validateTaskForm, type TaskForm } from './task';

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
