import cookieParser from 'cookie-parser';
import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { EventBus } from '../../common/event/EventBus.js';
import { SESSION_COOKIE } from '../../common/http/AuthMiddleware.js';
import { AppError, errorHandler } from '../../common/http/errors.js';
import type { IAuthService, User } from '../identity/service/AuthService.js';
import type { MemberProfile, ProjectRoster } from '../project/service/GroupService.js';
import { analysisRouter } from './controller/AnalysisController.js';
import type { MemberFlag, MemberResult } from './domain/MemberReport.js';
import type { IAnalysisRepository } from './repository/AnalysisRepository.js';
import { ContributionAnalysisService } from './service/ContributionAnalysisService.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const projectId = id(1);
const [groupId, otherGroupId] = [id(2), id(3)];
const [instructorId, otherInstructorId, outsiderId] = [id(10), id(11), id(13)];
const [aliceUser, bobUser] = [id(20), id(21)];
const [alice, bob] = [id(30), id(31)];
const JOINED = new Date('2026-09-15T02:00:00Z');

const roster: ProjectRoster = {
  status: 'ACTIVE',
  startDate: new Date('2026-09-01T00:00:00Z'),
  instructorUserIds: [instructorId],
  groups: [
    {
      groupId,
      members: [
        { memberId: alice, userId: aliceUser, status: 'ACTIVE' },
        { memberId: bob, userId: bobUser, status: 'ACTIVE' },
      ],
    },
  ],
};

const profile = (memberId: string, userId: string, name: string): MemberProfile => ({
  memberId,
  userId,
  name,
  email: `${name.toLowerCase()}@teamtrace.test`,
  groupId,
  groupName: 'Group 3',
  projectId,
  isLeader: memberId === bob,
  status: 'ACTIVE',
  joinedAt: JOINED,
  leftAt: null,
});
const profiles = [profile(alice, aliceUser, 'Alice'), profile(bob, bobUser, 'Bob')];

const result: MemberResult = {
  run: {
    id: id(100),
    finishedAt: new Date('2026-10-12T03:00:00Z'),
    mode: 'RULES_ONLY_FEW_STUDENTS',
  },
  groupLabel: null,
  excludedIndicators: ['I5'],
  contributionScore: 0.42,
  indicators: { I1: 0.3, I2: 0.5, I3: 0.4, I4: 0.35, I6: 0.6 },
};

const flag: MemberFlag = {
  id: id(200),
  status: 'OPEN',
  source: 'RULE',
  explanation: 'I1 Points Done 0.30 × Fair Share; I3 commit days 0.40 × Fair Share',
  createdAt: new Date('2026-10-12T03:00:00Z'),
  decision: null,
};

function setup(options: { analysed?: boolean; flag?: MemberFlag } = {}) {
  const runs: IAnalysisRepository = {
    startRun: () => Promise.reject(new Error('unused')),
    findRun: async () => null,
    loadExistingFlags: async () => [],
    saveRun: () => Promise.reject(new Error('unused')),
    failRun: async () => {},
    failInterruptedRuns: async () => 0,
    findMemberResult: async (_p, _g, memberId) =>
      options.analysed === false || memberId !== alice ? null : result,
    listMemberFlags: async (memberId) => (memberId === alice ? [options.flag ?? flag] : []),
    findProjectResults: async () => null,
    listCurrentFlags: async () => new Map(),
  };
  return new ContributionAnalysisService(
    runs,
    {
      getRoster: async (p) => (p === projectId ? roster : null),
      getMemberProfile: async (m) => profiles.find((p) => p.memberId === m) ?? null,
      getReportRoster: async () => null,
      getGroupAccess: async () => null,
      listMyGroups: async () => [],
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
      getTasksForAnalysis: async () => [],
      getMemberTasks: async (_g, memberId) =>
        memberId === alice
          ? [
              {
                id: id(300),
                title: 'Login form',
                complexityPoints: 3,
                deadline: new Date('2026-10-01T00:00:00Z'),
                status: 'DONE',
                doneAt: new Date('2026-09-30T00:00:00Z'),
              },
            ]
          : [],
    },
    {
      getCommits: async () => [],
      getReviews: async () => [],
      getMemberActivity: async () => ({
        commits: [
          {
            sha: 'a'.repeat(40),
            day: '2026-09-20',
            linesChanged: 40,
            url: `https://github.com/team/repo/commit/${'a'.repeat(40)}`,
          },
        ],
        reviews: [{ prNumber: 7, day: '2026-09-21', url: 'https://github.com/team/repo/pull/7' }],
      }),
    },
    {
      getClosedRoundRatings: async () => [],
      getReceivedReviews: async () => [
        {
          roundId: id(400),
          roundClosedAt: new Date('2026-10-05T00:00:00Z'),
          reviewerMemberId: bob,
          reviewerName: 'Bob',
          score: 2,
          comment: 'Rarely joined the meetings',
        },
      ],
    },
    { detect: () => [] },
    new EventBus(),
  );
}

describe('ContributionAnalysisService.getMemberReport', () => {
  it('gives the Instructor indicators, score, flags, named Peer Reviews, source data and join date', async () => {
    const report = await setup().getMemberReport(groupId, alice, instructorId);

    expect(report.student).toMatchObject({ name: 'Alice', groupName: 'Group 3', joinedAt: JOINED });
    expect(report.analysisRun?.id).toBe(id(100));
    expect(report.contributionScore).toBe(0.42);
    expect(report.indicators).toEqual(result.indicators);
    expect(report.excludedIndicators).toEqual(['I5']);
    expect(report.flagThresholdK).toBe(0.5);
    expect(report.notice).toBe('A flag is a request for review, not a conclusion');
    expect(report.flags).toEqual([flag]);
    expect(report.flags[0]?.explanation).toContain('I1');
    expect(report.peerReviews).toEqual([
      expect.objectContaining({
        reviewerName: 'Bob',
        score: 2,
        comment: 'Rarely joined the meetings',
      }),
    ]);
    expect(report.sources.tasks.map((t) => t.title)).toEqual(['Login form']);
    expect(report.sources.commits[0]).toEqual({
      sha: 'a'.repeat(40),
      day: '2026-09-20',
      linesChanged: 40,
      url: expect.stringContaining('/commit/'),
    });
    expect(report.sources.reviews[0]?.prNumber).toBe(7);
  });

  it('shows the Student their own report without who rated them (NFR-11)', async () => {
    const report = await setup().getMemberReport(groupId, alice, aliceUser);
    expect(report.contributionScore).toBe(0.42);
    expect(report.flags).toHaveLength(1);
    expect(report.peerReviews).toBeNull();
  });

  it('hides the reason of a flag decision from the Student', async () => {
    const decision = {
      status: 'REJECTED' as const,
      actorName: 'Instructor',
      reason: 'Private note of the Instructor',
      occurredAt: new Date('2026-10-13T03:00:00Z'),
    };
    const service = setup({ flag: { ...flag, status: 'REJECTED', decision } });
    const seenBy = async (viewer: string) =>
      (await service.getMemberReport(groupId, alice, viewer)).flags[0]?.decision;
    expect(await seenBy(instructorId)).toEqual(decision);
    expect(await seenBy(aliceUser)).toEqual({ ...decision, reason: null });
  });

  it('refuses the Group Leader and other members (BR-29, NFR-12)', async () => {
    await expect(setup().getMemberReport(groupId, alice, bobUser)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
  });

  it('hides the member from outsiders, other Instructors and a wrong Group', async () => {
    const service = setup();
    for (const viewer of [outsiderId, otherInstructorId]) {
      await expect(service.getMemberReport(groupId, alice, viewer)).rejects.toMatchObject({
        code: 'NOT_FOUND',
      });
    }
    await expect(service.getMemberReport(otherGroupId, alice, instructorId)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(service.getMemberReport(groupId, id(99), instructorId)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('still opens before the first analysis, with source data and no Indicators', async () => {
    const report = await setup({ analysed: false }).getMemberReport(groupId, alice, instructorId);
    expect(report.analysisRun).toBeNull();
    expect(report.contributionScore).toBeNull();
    expect(report.indicators).toEqual({});
    expect(report.sources.tasks).toHaveLength(1);
    expect(report.student.joinedAt).toEqual(JOINED);
  });
});

describe('GET /groups/:groupId/members/:memberId/report', () => {
  const accounts = new Map<string, User>(
    [
      [instructorId, 'INSTRUCTOR'],
      [aliceUser, 'STUDENT'],
      [bobUser, 'STUDENT'],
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
  const url = `/api/v1/groups/${groupId}/members/${alice}/report`;
  const get = (path: string, userId?: string) => {
    const req = request(server).get(path);
    return userId ? req.set('Cookie', `${SESSION_COOKIE}=${userId}`) : req;
  };

  it('answers 200 with the report for the Instructor, day-only commit dates', async () => {
    const res = await get(url, instructorId);
    expect(res.status).toBe(200);
    expect(res.body.student.joinedAt).toBe(JOINED.toISOString());
    expect(res.body.peerReviews[0].reviewerName).toBe('Bob');
    expect(res.body.sources.commits[0].day).toBe('2026-09-20');
    expect(res.body.sources.commits[0]).not.toHaveProperty('authoredAt');
  });

  it('answers 401, 403, 404 and 400 for the wrong caller or path', async () => {
    expect((await get(url)).status).toBe(401);
    expect((await get(url, bobUser)).status).toBe(403);
    expect((await get(url, outsiderId)).status).toBe(404);
    expect(
      (await get(`/api/v1/groups/${groupId}/members/not-a-uuid/report`, instructorId)).status,
    ).toBe(400);
  });
});
