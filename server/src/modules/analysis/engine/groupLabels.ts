import type { GroupIndicators } from './types.js';

export type GroupLabel = 'INSUFFICIENT_DATA' | 'TOO_EARLY' | 'WORK_CONCENTRATED';

// BR-31
export const WORK_CONCENTRATION_I1 = 2.0;

export function workCarriers(group: GroupIndicators): string[] {
  return [...group.members]
    .filter(([, values]) => values.I1 !== null && values.I1 >= WORK_CONCENTRATION_I1)
    .map(([memberId]) => memberId);
}

// BR-31: one member with I1 ≥ 2.0, or a high-side outlier found by the model (BR-18).
export function isWorkConcentrated(
  group: GroupIndicators,
  modelHighSideGroups: ReadonlySet<string> = new Set(),
): boolean {
  return workCarriers(group).length > 0 || modelHighSideGroups.has(group.groupId);
}

// BR-31: the member carrying the Group is never flagged, whichever detector fired.
export function exemptCarriers<T extends { memberId: string }>(
  flags: readonly T[],
  carriers: ReadonlySet<string>,
): T[] {
  return flags.filter((flag) => !carriers.has(flag.memberId));
}

// group_result holds one label; a Group without a score or too early to judge says so first.
export function groupLabel(state: {
  insufficientData: boolean;
  tooEarly: boolean;
  workConcentrated: boolean;
}): GroupLabel | null {
  if (state.insufficientData) return 'INSUFFICIENT_DATA';
  if (state.tooEarly) return 'TOO_EARLY';
  if (state.workConcentrated) return 'WORK_CONCENTRATED';
  return null;
}
