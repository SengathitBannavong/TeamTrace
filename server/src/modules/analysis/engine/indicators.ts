import {
  INDICATOR_CODES,
  type GroupActivity,
  type GroupIndicators,
  type IndicatorCode,
  type IndicatorValues,
  type MemberActivity,
} from './types.js';

export interface IndicatorCalculator {
  code(): IndicatorCode;
  compute(group: GroupActivity): Map<string, number | null>;
}

abstract class FairShareIndicator implements IndicatorCalculator {
  abstract code(): IndicatorCode;
  protected abstract hasData(group: GroupActivity): boolean;
  // null leaves the Student out of the Group mean and gives them 1.0 (BR-15).
  protected abstract raw(member: MemberActivity): number | null;

  compute(group: GroupActivity): Map<string, number | null> {
    // FR20: Students who left the Group do not count towards Fair Share.
    const active = group.members.filter((m) => m.status === 'ACTIVE');
    const raws = new Map(active.map((m) => [m.memberId, this.raw(m)]));
    const counted = [...raws.values()].filter((v): v is number => v !== null);

    if (!this.hasData(group) || counted.length === 0) {
      return new Map(active.map((m) => [m.memberId, null]));
    }

    const fairShare = counted.reduce((sum, v) => sum + v, 0) / counted.length;
    return new Map(
      // fairShare 0 means every counted member is at 0: all equal, each holds one Fair Share.
      [...raws].map(([id, v]) => [id, v === null || fairShare === 0 ? 1 : v / fairShare]),
    );
  }
}

export class DonePointsIndicator extends FairShareIndicator {
  code = () => 'I1' as const;
  protected hasData = (g: GroupActivity) => g.sources.doneTasks > 0;
  protected raw = (m: MemberActivity) => m.donePoints;
}

export class OnTimeIndicator extends FairShareIndicator {
  code = () => 'I2' as const;
  protected hasData = () => true;
  protected raw = (m: MemberActivity) =>
    m.tasksDoneOrOverdue === 0 ? null : m.tasksDoneOnTime / m.tasksDoneOrOverdue;
}

export class CommitDaysIndicator extends FairShareIndicator {
  code = () => 'I3' as const;
  protected hasData = (g: GroupActivity) => g.sources.commits > 0;
  protected raw = (m: MemberActivity) => m.commitDays;
}

export class LinesChangedIndicator extends FairShareIndicator {
  code = () => 'I4' as const;
  protected hasData = (g: GroupActivity) => g.sources.commits > 0;
  protected raw = (m: MemberActivity) => m.linesChanged;
}

export class ReviewsIndicator extends FairShareIndicator {
  code = () => 'I5' as const;
  protected hasData = (g: GroupActivity) => g.sources.reviews > 0;
  protected raw = (m: MemberActivity) => m.reviewsOfOthers;
}

export class PeerReviewIndicator extends FairShareIndicator {
  code = () => 'I6' as const;
  protected hasData = () => true;
  protected raw = (m: MemberActivity) => m.peerReviewAverage;
}

export const INDICATOR_CALCULATORS: readonly IndicatorCalculator[] = [
  new DonePointsIndicator(),
  new OnTimeIndicator(),
  new CommitDaysIndicator(),
  new LinesChangedIndicator(),
  new ReviewsIndicator(),
  new PeerReviewIndicator(),
];

export function computeIndicators(
  group: GroupActivity,
  calculators: readonly IndicatorCalculator[] = INDICATOR_CALCULATORS,
): GroupIndicators {
  const results = new Map(calculators.map((c) => [c.code(), c.compute(group)]));
  const active = group.members.filter((m) => m.status === 'ACTIVE');

  const members = new Map<string, IndicatorValues>(
    active.map((m) => {
      const values = Object.fromEntries(
        INDICATOR_CODES.map((code) => [code, results.get(code)?.get(m.memberId) ?? null]),
      ) as IndicatorValues;
      return [m.memberId, values];
    }),
  );

  const hasData = (code: IndicatorCode) =>
    [...(results.get(code)?.values() ?? [])].some((v) => v !== null);

  return {
    groupId: group.groupId,
    available: INDICATOR_CODES.filter(hasData),
    dropped: INDICATOR_CODES.filter((code) => !hasData(code)),
    members,
  };
}
