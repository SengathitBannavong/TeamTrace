import { describe, expect, it } from 'vitest';
import type { ManagedUser } from '@/api/admin';
import { applyUpdated, canManage } from './admin';

const a: ManagedUser = { id: 'a', name: 'A', email: 'a@x', role: 'STUDENT', locked: true };
const b: ManagedUser = { id: 'b', name: 'B', email: 'b@x', role: 'STUDENT', locked: false };

describe('applyUpdated', () => {
  it('keeps locked when the response has none', () => {
    const next = applyUpdated([a, b], { id: 'a', name: 'A', email: 'a@x', role: 'INSTRUCTOR' });
    expect(next[0]).toMatchObject({ role: 'INSTRUCTOR', locked: true });
    expect(next[1]).toBe(b);
  });

  it('takes locked from the response', () => {
    expect(applyUpdated([a], { ...a, locked: false })[0]?.locked).toBe(false);
  });
});

describe('canManage', () => {
  it('blocks self and Admin accounts', () => {
    expect(canManage('a', a)).toBe(false);
    expect(canManage('x', { ...a, role: 'ADMIN' })).toBe(false);
    expect(canManage('x', a)).toBe(true);
  });
});
