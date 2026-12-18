import type { ManagedUser } from '@/api/admin';
import type { User } from '@/api/auth';

export function applyUpdated(
  users: ManagedUser[],
  updated: User & { locked?: boolean },
): ManagedUser[] {
  // The role endpoint returns no `locked`, so keep the value already shown.
  return users.map((u) =>
    u.id === updated.id ? { ...u, ...updated, locked: updated.locked ?? u.locked } : u,
  );
}

export function canManage(actorId: string | undefined, target: ManagedUser): boolean {
  return target.role !== 'ADMIN' && target.id !== actorId;
}
