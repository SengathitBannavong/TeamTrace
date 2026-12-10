export const INDICATOR_CODES = ['I1', 'I2', 'I3', 'I4', 'I5', 'I6'] as const;
export type IndicatorCode = (typeof INDICATOR_CODES)[number];

export type MemberActivity = {
  memberId: string;
  status: 'ACTIVE' | 'LEFT';
  donePoints: number;
  tasksDoneOnTime: number;
  tasksDoneOrOverdue: number;
  commitDays: number;
  linesChanged: number;
  reviewsOfOthers: number;
  peerReviewAverage: number | null;
};

// BR-15: "no data" means the whole Group has no source record; a member's 0 is data.
export type GroupSources = {
  doneTasks: number;
  commits: number;
  reviews: number;
};

export type GroupActivity = {
  groupId: string;
  sources: GroupSources;
  members: MemberActivity[];
};

export type IndicatorValues = Record<IndicatorCode, number | null>;

export type GroupIndicators = {
  groupId: string;
  available: IndicatorCode[];
  dropped: IndicatorCode[];
  members: Map<string, IndicatorValues>;
};
