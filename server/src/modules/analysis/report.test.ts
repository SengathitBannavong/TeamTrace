import cookieParser from 'cookie-parser';
import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { EventBus } from '../../common/event/EventBus.js';
import { SESSION_COOKIE } from '../../common/http/AuthMiddleware.js';
import { AppError, errorHandler } from '../../common/http/errors.js';
import type { IAuthService, User } from '../identity/service/AuthService.js';
import type { GroupAccess, ReportRoster } from '../project/service/GroupService.js';
import type { TaskSnapshot } from '../task/service/TaskQuery.js';
import { analysisRouter } from './controller/AnalysisController.js';
import type { ProjectResults, ReportFlag } from './domain/Report.js';
import type { IAnalysisRepository } from './repository/AnalysisRepository.js';
import { ContributionAnalysisService } from './service/ContributionAnalysisService.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const projectId = id(1);
const [groupId, otherGroupId] = [id(2), id(3)];
const [instructorId, otherInstructorId, outsiderId] = [id(10), id(11), id(13)];
const [leaderUser, aliceUser, leftUser, daveUser] = [id(20), id(21), id(22), id(23)];
const [leader, alice, left, dave] = [id(30), id(31), id(32), id(33)];
const NOW = new Date('2026-09-20T05:00:00Z');

const roster: ReportRoster = {
  projectId,
  projectName: 'IT4490 Project',
  startDate: new Date('2026-09-01T00:00:00Z'),
  endDate: new Date('2026-12-31T00:00:00Z'),
  instructorUserIds: [instructorId],
  groups: [
    {
      groupId,
      name: 'Group 3',
      members: [
        { memberId: leader, userId: leaderUser, name: 'Lan', isLeader: true, status: 'ACTIVE' },
        {
          memberId: alice,
          userId: aliceUser,
          name: 'Alice',
          studentCode: '20990002',
          isLeader: false,
          status: 'ACTIVE',
        },
        { memberId: left, userId: leftUser, name: 'Gone', isLeader: false, status: 'LEFT' },
      ],
    },
    {
      groupId: otherGroupId,
      name: 'Group 4',
      members: [
        { memberId: dave, userId: daveUser, name: 'Dave', isLeader: true, status: 'ACTIVE' },
      ],
    },
  ],
};

const results: ProjectResults = {
  run: { id: id(100), finishedAt: new Date('2026-09-19T03:00:00Z'), mode: 'HYBRID' },
  groups: new Map([[groupId, { label: 'WORK_CONCENTRATED', excludedIndicators: ['I5'] }]]),
  members: new Map([
    [leader, { contributionScore: 1.6, indicators: { I1: 2.1, I2: 1.2, I6: 1.1 } }],
    [alice, { contributionScore: 0.42, indicators: { I1: 0.3, I2: 0.5, I6: 0.6 } }],
  ]),
};
const aliceFlag: ReportFlag = { id: id(200), status: 'OPEN', source: 'RULE' };

const task = (n: number, group: string, doneAt: string | null): TaskSnapshot => ({
  id: id(300 + n),
  groupId: group,
  assigneeUserId: aliceUser,
  complexityPoints: 3,
  deadline: new Date('2026-10-01T00:00:00Z'),
  status: doneAt ? 'DONE' : 'IN_PROGRESS',
  doneAt: doneAt ? new Date(doneAt) : null,
  history: [],
});

function access(group: string, userId: string): GroupAccess | null {
  const g = roster.groups.find((x) => x.groupId === group);
  if (!g) return null;
  const base = {
    groupId: group,
    projectId,
    projectStatus: 'ACTIVE' as const,
    groupingLocked: false,
  };
  const member = g.members.find((m) => m.userId === userId && m.status === 'ACTIVE');
  if (member) return { ...base, role: member.isLeader ? 'LEADER' : 'MEMBER' };
  return roster.instructorUserIds.includes(userId) ? { ...base, role: 'INSTRUCTOR' } : null;
}

function setup(options: { analysed?: boolean; now?: Date } = {}) {
  const runs: IAnalysisRepository = {
    startRun: () => Promise.reject(new Error('unused')),
    findRun: async () => null,
    loadExistingFlags: async () => [],
    saveRun: () => Promise.reject(new Error('unused')),
    failRun: async () => {},
    failInterruptedRuns: async () => 0,
    findMemberResult: async () => null,
    listMemberFlags: async () => [],
    findProjectResults: async () => (options.analysed === false ? null : results),
    listCurrentFlags: async () => new Map([[alice, aliceFlag]]),
  };
  return new ContributionAnalysisService(
    runs,
    {
      getRoster: async () => null,
      getMemberProfile: async () => null,
      getReportRoster: async (p) => (p === projectId ? roster : null),
      getGroupAccess: async (g, u) => access(g, u),
      listMyGroups: async (u) =>
        roster.groups
          .filter((g) => g.members.some((m) => m.userId === u && m.status === 'ACTIVE'))
          .map((g) => ({ id: g.groupId, projectId, name: g.name })),
    },
    {
      getConfig: async () => ({
        weights: { I1: 25, I2: 15, I3: 15, I4: 15, I5: 10, I6: 20 },
        flagThresholdK: 0.5,
        warmUpWeeks: 2,
        minTaskDone: 5,
      }),
    },
    {
      getTasksForAnalysis: async () => [
        // 18:00 UTC is already the next day in Vietnam.
        task(1, groupId, '2026-09-10T18:00:00Z'),
        task(2, groupId, '2026-09-12T02:00:00Z'),
        task(3, groupId, null),
        task(4, otherGroupId, '2026-09-12T02:00:00Z'),
      ],
      getMemberTasks: async () => [],
    },
    {
      getCommits: async () => [
        { groupId, authorUserId: aliceUser, day: '2026-09-11', linesChanged: 5, isMerge: false },
        { groupId, authorUserId: aliceUser, day: '2026-09-11', linesChanged: 9, isMerge: false },
        { groupId, authorUserId: leaderUser, day: '2026-09-11', linesChanged: 1, isMerge: true },
        {
          groupId: otherGroupId,
          authorUserId: daveUser,
          day: '2026-09-11',
          linesChanged: 3,
          isMerge: false,
        },
      ],
      getReviews: async () => [
        {
          groupId,
          prNumber: 7,
          reviewerUserId: leaderUser,
          prAuthorUserId: aliceUser,
          day: '2026-09-12',
        },
      ],
      getMemberActivity: async () => ({ commits: [], reviews: [] }),
    },
    { getClosedRoundRatings: async () => [], getReceivedReviews: async () => [] },
    { detect: () => [] },
    new EventBus(),
    () => options.now ?? NOW,
  );
}

describe('ContributionAnalysisService.getReport', () => {
  it('gives the Instructor every Group with label, excluded Indicators, scores and current flags', async () => {
    const report = await setup().getReport(projectId, instructorId);

    expect(report.analysisRun?.id).toBe(id(100));
    expect(report.missingData).toEqual([]);
    expect(report.flagThresholdK).toBe(0.5);
    expect(report.notice).toBe('A flag is a request for review, not a conclusion');
    const [g3, g4] = report.groups;
    expect(g3).toMatchObject({
      name: 'Group 3',
      label: 'WORK_CONCENTRATED',
      excludedIndicators: ['I5'],
    });
    expect(g3?.members.map((m) => m.name)).toEqual(['Lan', 'Alice']);
    expect(g3?.members[1]).toMatchObject({
      contributionScore: 0.42,
      indicators: { I1: 0.3, I2: 0.5, I6: 0.6 },
      flag: aliceFlag,
    });
    expect(g4).toMatchObject({ name: 'Group 4', label: null, excludedIndicators: [] });
    expect(g4?.members[0]).toMatchObject({ contributionScore: null, indicators: {}, flag: null });
  });

  it('says why the report is empty before the first successful analysis', async () => {
    const report = await setup({ analysed: false }).getReport(projectId, instructorId);
    expect(report.analysisRun).toBeNull();
    expect(report.missingData).toEqual(['No analysis has succeeded for this Project yet']);
    expect(report.groups[0]?.members[0]).toMatchObject({ contributionScore: null, indicators: {} });
  });

  it('refuses Students of the Project and hides it from outsiders', async () => {
    const service = setup();
    await expect(service.getReport(projectId, leaderUser)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    for (const viewer of [outsiderId, otherInstructorId]) {
      await expect(service.getReport(projectId, viewer)).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
    }
  });
});

describe('ContributionAnalysisService.getGroupReport', () => {
  it('gives the Instructor the whole Group with the Project it belongs to', async () => {
    const report = await setup().getGroupReport(groupId, instructorId);
    expect(report).toMatchObject({ projectId, projectName: 'IT4490 Project', name: 'Group 3' });
    expect(report.members[1]).toMatchObject({ contributionScore: 0.42, flag: aliceFlag });
    expect(report.members[1]?.indicators.I6).toBe(0.6);
  });

  it('shows the Group Leader only I1–I5 of the others, never their score or flag (BR-29)', async () => {
    const report = await setup().getGroupReport(groupId, leaderUser);
    const other = report.members.find((m) => m.memberId === alice);
    expect(other).toMatchObject({
      contributionScore: null,
      flag: null,
      indicators: { I1: 0.3, I2: 0.5 },
    });
    expect(other?.indicators).not.toHaveProperty('I6');
    const own = report.members.find((m) => m.memberId === leader);
    expect(own).toMatchObject({ contributionScore: 1.6, indicators: { I6: 1.1 } });
  });

  it('gives the Student Code to the Instructor, not to the Group Leader', async () => {
    const codeSeenBy = async (viewerId: string) =>
      (await setup().getGroupReport(groupId, viewerId)).members.find((m) => m.memberId === alice)
        ?.studentCode;
    expect(await codeSeenBy(instructorId)).toBe('20990002');
    expect(await codeSeenBy(leaderUser)).toBeNull();
  });

  it('refuses an ordinary member and hides the Group from outsiders', async () => {
    const service = setup();
    await expect(service.getGroupReport(groupId, aliceUser)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    for (const viewer of [outsiderId, otherInstructorId, leftUser, daveUser]) {
      await expect(service.getGroupReport(groupId, viewer)).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
    }
  });
});

describe('ContributionAnalysisService.getActivity', () => {
  it('counts commits, finished Tasks and reviews of the Group per Vietnam day', async () => {
    const activity = await setup().getActivity(groupId, aliceUser, {
      from: '2026-09-10',
      to: '2026-09-12',
    });
    expect(activity.days).toEqual([
      { date: '2026-09-10', commits: 0, tasksDone: 0, reviews: 0 },
      { date: '2026-09-11', commits: 2, tasksDone: 1, reviews: 0 },
      { date: '2026-09-12', commits: 0, tasksDone: 1, reviews: 1 },
    ]);
  });

  it('defaults to the Project start up to today', async () => {
    const activity = await setup().getActivity(groupId, instructorId, {});
    expect(activity.from).toBe('2026-09-01');
    expect(activity.to).toBe('2026-09-20');
    expect(activity.days).toHaveLength(20);
  });

  it('returns no days before the Project starts instead of failing', async () => {
    const service = setup({ now: new Date('2026-08-20T05:00:00Z') });
    expect(await service.getActivity(groupId, instructorId, {})).toEqual({
      from: '2026-09-01',
      to: '2026-09-01',
      days: [],
    });
  });

  it('rejects a reversed range and hides the Group from outsiders', async () => {
    const service = setup();
    await expect(
      service.getActivity(groupId, instructorId, { from: '2026-09-12', to: '2026-09-10' }),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    await expect(service.getActivity(groupId, outsiderId, {})).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });
});

describe('ContributionAnalysisService.listMyReports', () => {
  it('tells a Student which member they are in each Group', async () => {
    expect(await setup().listMyReports(leaderUser)).toEqual([
      {
        projectId,
        projectName: 'IT4490 Project',
        groupId,
        groupName: 'Group 3',
        memberId: leader,
        isLeader: true,
      },
    ]);
    expect(await setup().listMyReports(leftUser)).toEqual([]);
  });
});

describe('report endpoints', () => {
  const accounts = new Map<string, User>(
    [
      [instructorId, 'INSTRUCTOR'],
      [leaderUser, 'STUDENT'],
      [aliceUser, 'STUDENT'],
      [outsiderId, 'STUDENT'],
    ].map(([userId, role]) => [
      userId,
      { id: userId, name: userId, email: `${userId}@teamtrace.test`, role: role as User['role'] },
    ]),
  );
  const auth: Pick<IAuthService, 'verifyToken'> = {
    async verifyToken(token) {
      const account = accounts.get(token);
      if (!account) throw new AppError('UNAUTHENTICATED', 'Not signed in');
      return account;
    },
  };
  const server = express();
  server.use(express.json());
  server.use(cookieParser());
  server.use('/api/v1', analysisRouter(setup(), auth));
  server.use(errorHandler);
  const get = (path: string, userId?: string) => {
    const req = request(server).get(`/api/v1${path}`);
    return userId ? req.set('Cookie', `${SESSION_COOKIE}=${userId}`) : req;
  };

  it('GET /projects/:projectId/report answers 200, 401, 403, 404 and 400', async () => {
    const res = await get(`/projects/${projectId}/report`, instructorId);
    expect(res.status).toBe(200);
    expect(res.body.groups[0].members[1].flag.status).toBe('OPEN');
    expect((await get(`/projects/${projectId}/report`)).status).toBe(401);
    expect((await get(`/projects/${projectId}/report`, aliceUser)).status).toBe(403);
    expect((await get(`/projects/${projectId}/report`, outsiderId)).status).toBe(404);
    expect((await get('/projects/nope/report', instructorId)).status).toBe(400);
  });

  it('GET /groups/:groupId/report filters the Leader on the server', async () => {
    const res = await get(`/groups/${groupId}/report`, leaderUser);
    expect(res.status).toBe(200);
    const other = res.body.members.find((m: { memberId: string }) => m.memberId === alice);
    expect(other.contributionScore).toBeNull();
    expect(other.flag).toBeNull();
    expect(other.indicators).not.toHaveProperty('I6');
    expect((await get(`/groups/${groupId}/report`, aliceUser)).status).toBe(403);
    expect((await get(`/groups/${groupId}/report`, outsiderId)).status).toBe(404);
  });

  it('GET /groups/:groupId/activity returns dates without a time and validates the range', async () => {
    const res = await get(`/groups/${groupId}/activity?from=2026-09-11&to=2026-09-11`, aliceUser);
    expect(res.status).toBe(200);
    expect(res.body.days).toEqual([{ date: '2026-09-11', commits: 2, tasksDone: 1, reviews: 0 }]);
    expect((await get(`/groups/${groupId}/activity?from=11-09-2026`, aliceUser)).status).toBe(400);
    expect((await get(`/groups/${groupId}/activity`, outsiderId)).status).toBe(404);
  });

  it('GET /me/reports is for Students only', async () => {
    const res = await get('/me/reports', aliceUser);
    expect(res.status).toBe(200);
    expect(res.body.reports[0]).toMatchObject({ memberId: alice, isLeader: false });
    expect((await get('/me/reports', instructorId)).status).toBe(403);
  });
});
