import { describe, expect, it } from 'vitest';
import { mockUsers } from './admin.mock';

describe('mockUsers', () => {
  it('returns everyone without filters', () => {
    expect(mockUsers('', '').length).toBeGreaterThanOrEqual(8);
  });

  it('matches name or email case-insensitively', () => {
    expect(mockUsers('LAN.VT', '').map((u) => u.id)).toEqual(['mock-7']);
    expect(mockUsers('bình', '').map((u) => u.id)).toEqual(['mock-2']);
  });

  it('filters by role and combines with the query', () => {
    expect(mockUsers('', 'ADMIN')).toHaveLength(1);
    expect(mockUsers('hust', 'INSTRUCTOR').every((u) => u.role === 'INSTRUCTOR')).toBe(true);
    expect(mockUsers('an.nv', 'INSTRUCTOR')).toHaveLength(0);
  });
});
