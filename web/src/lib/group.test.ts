import { describe, expect, it } from 'vitest';
import { ApiError } from '@/api/client';
import type { JoinRequest, ProjectGroup } from '@/api/groups';
import { canLeave, explainGroupError, findMyGroup, isRouteMissing, pendingRequests } from './group';

const group = (overrides: Partial<ProjectGroup> = {}): ProjectGroup => ({
  id: 'g1',
  name: 'Nhóm 1',
  leaderId: 'u1',
  members: [
    { userId: 'u1', name: 'An', isLeader: true },
    { userId: 'u2', name: 'Bình', isLeader: false },
  ],
  ...overrides,
});

const request = (status: JoinRequest['status']): JoinRequest => ({
  id: 'r',
  groupId: 'g1',
  userId: 'u3',
  status,
  decidedBy: null,
  decidedAt: null,
  createdAt: '2026-01-01T00:00:00Z',
});

describe('group helpers', () => {
  it('finds the Group a user belongs to', () => {
    expect(findMyGroup([group()], 'u2')?.id).toBe('g1');
    expect(findMyGroup([group()], 'u9')).toBeUndefined();
  });

  it('tells a missing route from a missing resource', () => {
    expect(isRouteMissing(new ApiError(404, 'NOT_FOUND', 'Route not found'))).toBe(true);
    expect(isRouteMissing(new ApiError(404, 'NOT_FOUND', 'Project not found'))).toBe(false);
    expect(isRouteMissing(new Error('x'))).toBe(false);
  });

  it('keeps only pending requests', () => {
    expect(pendingRequests([request('PENDING'), request('APPROVED')])).toHaveLength(1);
  });

  it('allows leaving only for a non-leader while grouping is open', () => {
    expect(canLeave(group(), 'u2', false)).toBe(true);
    expect(canLeave(group(), 'u2', true)).toBe(false);
    expect(canLeave(group(), 'u1', false)).toBe(false);
  });

  it('shows the server message for API errors', () => {
    expect(explainGroupError(new ApiError(409, 'CONFLICT', 'Group is full'))).toBe('Group is full');
    expect(explainGroupError(new Error('x'))).toMatch(/kết nối/);
  });
});
