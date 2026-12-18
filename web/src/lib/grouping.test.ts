import { describe, expect, it } from 'vitest';
import { ApiError } from '@/api/client';
import { groupingErrorMessage, moveTargets } from './grouping';

describe('moveTargets', () => {
  it('excludes the Group the Student is already in', () => {
    const groups = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    expect(moveTargets(groups, 'b').map((g) => g.id)).toEqual(['a', 'c']);
  });
});

describe('groupingErrorMessage', () => {
  it('uses the server message when present', () => {
    expect(groupingErrorMessage(new ApiError(409, 'CONFLICT', 'Project is closed'), 'x')).toBe(
      'Project is closed',
    );
  });

  it('falls back to a status message, then to the fallback', () => {
    expect(groupingErrorMessage(new ApiError(403, 'FORBIDDEN', ''), 'x')).toContain('quyền');
    expect(groupingErrorMessage(new ApiError(500, 'INTERNAL', ''), 'x')).toBe('x');
    expect(groupingErrorMessage(new Error('boom'), 'x')).toBe('x');
  });
});
