// MISS-API: using mock this time: report endpoints are built in #148.
import type { GroupActivity, GroupReport, ProjectReport, ReportGroup } from './report';

const groups: ReportGroup[] = [
  {
    groupId: 'mock-g3',
    name: 'Group 3',
    label: 'WORK_CONCENTRATED',
    excludedIndicators: ['I5'],
    members: [
      {
        memberId: 'mock-m1',
        name: 'Nguyễn Văn A',
        contributionScore: 0.42,
        indicators: { I1: 0.3, I2: 0.5, I3: 0.4, I4: 0.35, I6: 0.6 },
        flag: { id: 'mock-f1', status: 'OPEN', source: 'RULE_AND_MODEL' },
      },
      {
        memberId: 'mock-m2',
        name: 'Trần Thị B',
        contributionScore: 1.6,
        indicators: { I1: 2.1, I2: 1.2, I3: 1.4, I4: 1.8, I6: 1.1 },
        flag: null,
      },
      {
        memberId: 'mock-m3',
        name: 'Lê Văn C',
        contributionScore: 1.0,
        indicators: { I1: 0.9, I2: 1.1, I3: 1.0, I4: 0.85, I6: 1.0 },
        flag: null,
      },
    ],
  },
  {
    groupId: 'mock-g4',
    name: 'Group 4',
    label: null,
    excludedIndicators: [],
    members: [
      {
        memberId: 'mock-m4',
        name: 'Phạm Thị D',
        contributionScore: 0.9,
        indicators: { I1: 0.9, I2: 1.0, I3: 0.8, I4: 1.0, I5: 0.7, I6: 1.0 },
        flag: { id: 'mock-f2', status: 'AWAITING_EXPLANATION', source: 'RULE' },
      },
      {
        memberId: 'mock-m5',
        name: 'Hoàng Văn E',
        contributionScore: 1.1,
        indicators: { I1: 1.1, I2: 1.0, I3: 1.2, I4: 1.0, I5: 1.3, I6: 1.0 },
        flag: null,
      },
    ],
  },
  {
    groupId: 'mock-g5',
    name: 'Group 5',
    label: 'TOO_EARLY',
    excludedIndicators: ['I3', 'I4', 'I5'],
    members: [],
  },
];

const notice = 'A flag is a request for review, not a conclusion';
const analysisRun = { id: 'mock-run', finishedAt: '2026-12-08T06:00:00Z', mode: 'HYBRID' };

export const mockProjectReport = (): ProjectReport => ({ analysisRun, notice, groups });

export const mockGroupReport = (groupId: string): GroupReport => {
  const g = groups.find((x) => x.groupId === groupId) ?? groups[0];
  return { ...g, analysisRun, notice, flagThresholdK: 0.5 };
};

export const mockGroupActivity = (): GroupActivity => ({
  days: Array.from({ length: 14 }, (_, i) => ({
    date: `2026-12-${String(i + 1).padStart(2, '0')}`,
    commits: (i * 3) % 7,
    tasksDone: i % 4 === 0 ? 2 : i % 3,
    reviews: i % 5 === 0 ? 1 : 0,
  })),
});
