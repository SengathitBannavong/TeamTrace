import { describe, expect, it } from 'vitest';
import { ApiError } from '@/api/client';
import { groupingErrorMessage, matchesStudent, moveTargets, projectStudents } from './grouping';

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

describe('projectStudents', () => {
  it('lists Students without a Group first, then the members with their Group', () => {
    const groups = [
      {
        id: 'g1',
        name: 'Group 1',
        leaderId: 'a',
        members: [{ userId: 'a', name: 'An', isLeader: true }],
      },
    ];
    expect(projectStudents(groups, [{ userId: 'b', name: 'Bình' }])).toEqual([
      { userId: 'b', name: 'Bình', group: null, isLeader: false },
      { userId: 'a', name: 'An', group: { id: 'g1', name: 'Group 1' }, isLeader: true },
    ]);
  });
});

describe('matchesStudent', () => {
  it('finds by name without case or marks, and by MSSV', () => {
    expect(matchesStudent({ name: 'Đặng Thảo', studentCode: '20990007' }, 'dang th')).toBe(true);
    expect(matchesStudent({ name: 'Đặng Thảo', studentCode: '20990007' }, '0007')).toBe(true);
    expect(matchesStudent({ name: 'Đặng Thảo', studentCode: '20990007' }, 'Bùi')).toBe(false);
    expect(matchesStudent({ name: 'Đặng Thảo', studentCode: '20990007' }, ' ')).toBe(true);
  });
});
