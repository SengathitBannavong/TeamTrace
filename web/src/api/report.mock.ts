import type { GroupActivity, GroupReport, ProjectReport, ReportGroup } from './report';

const groups: ReportGroup[] = [
  {
    groupId: 'mock-g3',
    name: 'Group 3',
    label: 'WORK_CONCENTRATED',
    excludedIndicators: ['I5'],
    excludedIndicatorReasons: { I5: 'Chưa có lượt review PR trong Group.' },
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
        indicators: { I1: 2.1, I2: 1.2, I3: 1.4, I4: 1.8, I5: null, I6: 1.1 },
        flag: null,
      },
      {
        memberId: 'mock-m3',
        name: 'Lê Văn C',
        contributionScore: 1,
        indicators: { I1: 0.9, I2: 1.1, I3: 1, I4: 0.85, I5: null, I6: 1 },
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
        indicators: { I1: 0.9, I2: 1, I3: 0.8, I4: 1, I5: 0.7, I6: 1 },
        flag: { id: 'mock-f2', status: 'AWAITING_EXPLANATION', source: 'RULE' },
      },
      {
        memberId: 'mock-m5',
        name: 'Hoàng Văn E',
        contributionScore: 1.1,
        indicators: { I1: 1.1, I2: 1, I3: 1.2, I4: 1, I5: 1.3, I6: 1 },
        flag: null,
      },
    ],
  },
  {
    groupId: 'mock-g5',
    name: 'Group 5',
    label: 'TOO_EARLY',
    excludedIndicators: ['I3', 'I4', 'I5'],
    excludedIndicatorReasons: {
      I3: 'Chưa đồng bộ commit.',
      I4: 'Chưa đồng bộ commit.',
      I5: 'Chưa có lượt review PR.',
    },
    missingData: ['Chưa đồng bộ repository GitHub.'],
    members: [],
  },
];

const analysisRun = {
  id: 'mock-run',
  finishedAt: '2026-12-08T06:00:00Z',
  mode: 'HYBRID' as const,
};

export const mockProjectReport = (): ProjectReport => ({
  projectName: 'Project mẫu',
  analysisRun,
  notice: 'Cờ là yêu cầu xem xét, không phải kết luận.',
  groups,
});

export const mockGroupReport = (groupId: string): GroupReport => {
  const group = groups.find((candidate) => candidate.groupId === groupId) ?? groups[0];
  return {
    ...group,
    projectId: 'mock-project',
    projectName: 'Project mẫu',
    analysisRun,
    flagThresholdK: 0.5,
  };
};

export const mockGroupActivity = (): GroupActivity => ({
  days: Array.from({ length: 14 }, (_, index) => ({
    date: `2026-12-${String(index + 1).padStart(2, '0')}`,
    commits: (index * 3) % 7,
    tasksDone: index % 4 === 0 ? 2 : index % 3,
    reviews: index % 5 === 0 ? 1 : 0,
  })),
});
