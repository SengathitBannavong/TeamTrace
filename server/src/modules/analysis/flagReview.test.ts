import cookieParser from 'cookie-parser';
import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { EventBus } from '../../common/event/EventBus.js';
import { SESSION_COOKIE } from '../../common/http/AuthMiddleware.js';
import { AppError, errorHandler } from '../../common/http/errors.js';
import type { INotificationRepository } from '../identity/repository/NotificationRepository.js';
import type { IAuthService, User } from '../identity/service/AuthService.js';
import { NotificationListener } from '../identity/service/NotificationListener.js';
import type { ProjectRoster } from '../project/service/GroupService.js';
import { flagRouter } from './controller/FlagController.js';
import type {
  ExplanationRecord,
  FlagEventRecord,
  FlagRecord,
  FlagStatus,
  MemberIndicators,
} from './domain/Flag.js';
import type { FlagTransition, IFlagRepository } from './repository/FlagRepository.js';
import { FlagReviewService } from './service/FlagReviewService.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const projectId = id(1);
const groupId = id(2);
const flagId = id(3);
const [instructorId, otherInstructorId, aliceUser, bobUser, leaderUser] = [
  id(10),
  id(11),
  id(20),
  id(21),
  id(22),
];
const [aliceMember, bobMember] = [id(30), id(31)];
const NOW = new Date('2026-10-12T03:00:00Z');
const INDICATORS: MemberIndicators = {
  score: 0.4,
  values: [
    { code: 'I1', value: 0.2 },
    { code: 'I2', value: 0.5 },
  ],
};

class FakeFlagRepository implements IFlagRepository {
  flag: FlagRecord = {
    id: flagId,
    memberId: aliceMember,
    userId: aliceUser,
    studentName: 'Alice',
    groupId,
    groupName: 'Group 1',
    projectId,
    status: 'OPEN',
    source: 'RULE',
    explanation: 'I1 is 0.2',
    contributionScore: 0.5,
    version: 0,
    createdAt: NOW,
  };
  events: FlagEventRecord[] = [];
  snapshots: FlagTransition[] = [];
  explanations: ExplanationRecord[] = [];

  async listByProject(project: string, status?: FlagStatus) {
    const match = project === this.flag.projectId && (!status || this.flag.status === status);
    return match ? [this.flag] : [];
  }
  async listByUser(userId: string) {
    return userId === this.flag.userId ? [this.flag] : [];
  }
  async findById(flag: string) {
    return flag === this.flag.id ? { ...this.flag } : null;
  }
  async listEvents() {
    return this.events;
  }
  async listExplanations() {
    return this.explanations;
  }
  async latestIndicators() {
    return INDICATORS;
  }
  async transition(c: FlagTransition) {
    if (c.version !== this.flag.version || c.from !== this.flag.status) return false;
    this.flag = { ...this.flag, status: c.to, version: c.version + 1 };
    this.snapshots.push(c);
    this.events.push({
      fromStatus: c.from,
      toStatus: c.to,
      actorName: 'Instructor',
      reason: c.reason,
      contributionScore: c.score,
      occurredAt: NOW,
    });
    return true;
  }
  async addExplanation(_flag: string, content: string, evidenceLink: string | null) {
    const e = { id: id(500 + this.explanations.length), content, evidenceLink, submittedAt: NOW };
    this.explanations.push(e);
    return e;
  }
}

function setup(status: 'ACTIVE' | 'CLOSED' = 'ACTIVE') {
  const roster: ProjectRoster = {
    status,
    startDate: new Date('2026-09-01T00:00:00Z'),
    instructorUserIds: [instructorId],
    groups: [
      {
        groupId,
        members: [
          { memberId: aliceMember, userId: aliceUser, status: 'ACTIVE' },
          { memberId: bobMember, userId: bobUser, status: 'ACTIVE' },
          { memberId: id(32), userId: leaderUser, status: 'ACTIVE' },
        ],
      },
    ],
  };
  const repository = new FakeFlagRepository();
  const events = new EventBus();
  const freeRider: [string, boolean][] = [];
  const sent: { userIds: string[]; type: string; content: string; link: string }[] = [];
  const notifications = {
    createForUsers: async (userIds: string[], type: string, content: string, link: string) => {
      sent.push({ userIds, type, content, link });
    },
  } as unknown as INotificationRepository;
  new NotificationListener(notifications).subscribe(events);
  const service = new FlagReviewService(
    repository,
    {
      getRoster: async (p) => (p === projectId ? roster : null),
      setFreeRider: async (member, value) => {
        freeRider.push([member, value]);
      },
    },
    events,
  );

  const accounts = new Map<string, User>(
    [
      [instructorId, 'INSTRUCTOR'],
      [otherInstructorId, 'INSTRUCTOR'],
      [aliceUser, 'STUDENT'],
      [bobUser, 'STUDENT'],
      [leaderUser, 'STUDENT'],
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
  server.use('/api/v1', flagRouter(service, auth));
  server.use(errorHandler);
  return { server, repository, freeRider, sent };
}

const as = (userId: string) => `${SESSION_COOKIE}=${userId}`;
const reason = 'Reviewed the commits and tasks';
const post = (s: express.Express, path: string, user: string, body: object) =>
  request(s).post(`/api/v1${path}`).set('Cookie', as(user)).send(body);
const get = (s: express.Express, path: string, user: string) =>
  request(s).get(`/api/v1${path}`).set('Cookie', as(user));

describe('flag review endpoints', () => {
  let t: ReturnType<typeof setup>;
  beforeEach(() => {
    t = setup();
  });

  it("lists a Project's flags for its Instructor, filtered by status", async () => {
    const res = await get(t.server, `/projects/${projectId}/flags`, instructorId);
    expect(res.status).toBe(200);
    expect(res.body.flags[0]).toMatchObject({
      id: flagId,
      memberId: aliceMember,
      studentName: 'Alice',
      groupName: 'Group 1',
      status: 'OPEN',
      contributionScore: 0.5,
      version: 0,
    });
    const none = await get(t.server, `/projects/${projectId}/flags?status=CONFIRMED`, instructorId);
    expect(none.body.flags).toEqual([]);
    expect(
      (await get(t.server, `/projects/${projectId}/flags?status=NOPE`, instructorId)).status,
    ).toBe(400);
  });

  it('refuses the list to Students and to an Instructor outside the Project', async () => {
    expect((await get(t.server, `/projects/${projectId}/flags`, aliceUser)).status).toBe(403);
    expect((await get(t.server, `/projects/${projectId}/flags`, otherInstructorId)).status).toBe(
      404,
    );
  });

  it('shows a flag with events and explanations to the Instructor and the flagged Student only', async () => {
    for (const user of [instructorId, aliceUser]) {
      const res = await get(t.server, `/flags/${flagId}`, user);
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ flag: { id: flagId }, events: [], explanations: [] });
    }
    // BR-29: another Student, the Group Leader and a foreign Instructor never learn it exists.
    for (const user of [bobUser, leaderUser, otherInstructorId]) {
      expect((await get(t.server, `/flags/${flagId}`, user)).status).toBe(404);
      expect((await get(t.server, `/flags/${flagId}/explanation`, user)).status).toBe(404);
    }
    expect((await get(t.server, `/flags/${id(99)}`, instructorId)).status).toBe(404);
  });

  it('hides the reason of a decision from the Student, but not the request to them', async () => {
    const ask = 'Please explain the missing commits';
    await post(t.server, `/flags/${flagId}/request-explanation`, instructorId, {
      content: ask,
      version: 0,
    });
    await post(t.server, `/flags/${flagId}/reject`, instructorId, { reason, version: 1 });

    const reasons = async (user: string) =>
      (await get(t.server, `/flags/${flagId}`, user)).body.events.map(
        (e: { reason: string | null }) => e.reason,
      );
    expect(await reasons(instructorId)).toEqual([ask, reason]);
    expect(await reasons(aliceUser)).toEqual([ask, null]);
  });

  it('explains the flag from the latest Indicators', async () => {
    const res = await get(t.server, `/flags/${flagId}/explanation`, aliceUser);
    expect(res.body).toEqual({
      explanation: 'I1 is 0.2',
      contributionScore: 0.4,
      indicators: INDICATORS.values,
    });
  });

  it('confirms: marks the Free-rider, snapshots the Indicators and notifies the Student', async () => {
    const res = await post(t.server, `/flags/${flagId}/confirm`, instructorId, {
      reason,
      version: 0,
    });
    expect(res.status).toBe(200);
    expect(res.body.flag).toMatchObject({ status: 'CONFIRMED', version: 1 });
    expect(t.freeRider).toEqual([[aliceMember, true]]);
    expect(t.repository.snapshots[0]).toMatchObject({
      actorId: instructorId,
      from: 'OPEN',
      to: 'CONFIRMED',
      reason,
      score: 0.4,
      indicators: INDICATORS.values,
    });
    expect(t.sent).toEqual([
      {
        userIds: [aliceUser],
        type: 'FLAG_DECIDED',
        content: 'Giảng viên đã xác nhận cờ đóng góp của bạn.',
        link: `/student/flags/${flagId}`,
      },
    ]);
  });

  it('rejects without touching the Free-rider mark, then reopens a confirmed flag and clears it', async () => {
    const rejected = await post(t.server, `/flags/${flagId}/reject`, instructorId, {
      reason,
      version: 0,
    });
    expect(rejected.body.flag.status).toBe('REJECTED');
    expect(t.freeRider).toEqual([]);
    expect(t.sent[0].content).toBe('Giảng viên đã bác bỏ cờ đóng góp của bạn.');

    await post(t.server, `/flags/${flagId}/reopen`, instructorId, { reason, version: 1 });
    await post(t.server, `/flags/${flagId}/confirm`, instructorId, { reason, version: 2 });
    const reopened = await post(t.server, `/flags/${flagId}/reopen`, instructorId, {
      reason,
      version: 3,
    });
    expect(reopened.body.flag).toMatchObject({ status: 'OPEN', version: 4 });
    expect(t.freeRider).toEqual([
      [aliceMember, true],
      [aliceMember, false],
    ]);
  });

  it('requests an explanation, notifies the Student and lets only them answer', async () => {
    const res = await post(t.server, `/flags/${flagId}/request-explanation`, instructorId, {
      content: 'Please explain the missing commits',
      version: 0,
    });
    expect(res.body.flag.status).toBe('AWAITING_EXPLANATION');
    expect(t.repository.events[0].reason).toBe('Please explain the missing commits');
    expect(t.sent[0]).toMatchObject({
      userIds: [aliceUser],
      type: 'EXPLANATION_REQUESTED',
      link: `/student/flags/${flagId}`,
    });

    const link = 'https://example.com/evidence';
    const sent = await post(t.server, `/flags/${flagId}/explanations`, aliceUser, {
      content: ' I was ill ',
      evidenceLink: link,
    });
    expect(sent.status).toBe(201);
    expect(sent.body.explanation).toMatchObject({ content: 'I was ill', evidenceLink: link });
    expect(t.sent[1]).toMatchObject({
      userIds: [instructorId],
      type: 'EXPLANATION_SUBMITTED',
      link: `/instructor/projects/${projectId}/flags/${flagId}`,
    });
    const detail = await get(t.server, `/flags/${flagId}`, instructorId);
    expect(detail.body.explanations).toHaveLength(1);
    expect(detail.body.events).toHaveLength(1);

    expect(
      (await post(t.server, `/flags/${flagId}/explanations`, bobUser, { content: 'x' })).status,
    ).toBe(404);
    expect(
      (await post(t.server, `/flags/${flagId}/explanations`, leaderUser, { content: 'x' })).status,
    ).toBe(404);
    expect(
      (await post(t.server, `/flags/${flagId}/explanations`, instructorId, { content: 'x' }))
        .status,
    ).toBe(403);
  });

  it('refuses an explanation unless it was requested, and a non-https link', async () => {
    const early = await post(t.server, `/flags/${flagId}/explanations`, aliceUser, {
      content: 'x',
    });
    expect(early.status).toBe(409);
    expect(early.body.error.code).toBe('INVALID_TRANSITION');
    const bad = await post(t.server, `/flags/${flagId}/explanations`, aliceUser, {
      content: 'x',
      evidenceLink: 'http://example.com',
    });
    expect(bad.status).toBe(400);
  });

  it('lets the Instructor decide without waiting, then refuses a late answer (US-39)', async () => {
    await post(t.server, `/flags/${flagId}/request-explanation`, instructorId, {
      content: 'Please explain the missing commits',
      version: 0,
    });
    const rejected = await post(t.server, `/flags/${flagId}/reject`, instructorId, {
      reason,
      version: 1,
    });
    expect(rejected.status).toBe(200);
    expect(rejected.body.flag.status).toBe('REJECTED');

    const late = await post(t.server, `/flags/${flagId}/explanations`, aliceUser, {
      content: 'Here is my side',
    });
    expect(late.status).toBe(409);
    expect(late.body.error.code).toBe('INVALID_TRANSITION');
    expect((await get(t.server, `/flags/${flagId}`, aliceUser)).body.explanations).toEqual([]);
  });

  it("lists only the Student's own flags", async () => {
    expect((await get(t.server, '/me/flags', aliceUser)).body.flags).toHaveLength(1);
    expect((await get(t.server, '/me/flags', bobUser)).body.flags).toEqual([]);
    expect((await get(t.server, '/me/flags', leaderUser)).body.flags).toEqual([]);
    expect((await get(t.server, '/me/flags', instructorId)).status).toBe(403);
  });

  it('refuses transitions the state table does not allow', async () => {
    for (const path of ['reopen']) {
      const res = await post(t.server, `/flags/${flagId}/${path}`, instructorId, {
        reason,
        version: 0,
      });
      expect(res.status).toBe(409);
      expect(res.body.error.code).toBe('INVALID_TRANSITION');
    }
    await post(t.server, `/flags/${flagId}/confirm`, instructorId, { reason, version: 0 });
    for (const path of ['confirm', 'reject']) {
      const res = await post(t.server, `/flags/${flagId}/${path}`, instructorId, {
        reason,
        version: 1,
      });
      expect(res.body.error.code).toBe('INVALID_TRANSITION');
    }
    const ask = await post(t.server, `/flags/${flagId}/request-explanation`, instructorId, {
      content: 'Please explain this',
      version: 1,
    });
    expect(ask.body.error.code).toBe('INVALID_TRANSITION');
    t.repository.flag.status = 'AUTO_CLOSED';
    const closed = await post(t.server, `/flags/${flagId}/reopen`, instructorId, {
      reason,
      version: 1,
    });
    expect(closed.body.error.code).toBe('INVALID_TRANSITION');
  });

  it('answers VERSION_CONFLICT for a stale version and changes nothing', async () => {
    const res = await post(t.server, `/flags/${flagId}/confirm`, instructorId, {
      reason,
      version: 5,
    });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('VERSION_CONFLICT');
    expect(t.repository.snapshots).toEqual([]);
    expect(t.freeRider).toEqual([]);
    expect(t.sent).toEqual([]);
  });

  it('answers VERSION_CONFLICT when the flag changes between the read and the write', async () => {
    t.repository.transition = async () => false;
    const res = await post(t.server, `/flags/${flagId}/reject`, instructorId, {
      reason,
      version: 0,
    });
    expect(res.body.error.code).toBe('VERSION_CONFLICT');
  });

  it('validates the body: reason 10-2000 trimmed, version an integer', async () => {
    for (const body of [
      { reason: '   short   ', version: 0 },
      { reason: 'x'.repeat(2001), version: 0 },
      { reason },
      { reason, version: 'a' },
      { reason, version: 0, extra: 1 },
    ]) {
      expect((await post(t.server, `/flags/${flagId}/confirm`, instructorId, body)).status).toBe(
        400,
      );
    }
    expect(
      (
        await post(t.server, `/flags/${flagId}/request-explanation`, instructorId, {
          content: 'short',
          version: 0,
        })
      ).status,
    ).toBe(400);
  });

  it('keeps decisions to Instructors of the Project', async () => {
    expect(
      (await post(t.server, `/flags/${flagId}/confirm`, aliceUser, { reason, version: 0 })).status,
    ).toBe(403);
    expect(
      (await post(t.server, `/flags/${flagId}/confirm`, otherInstructorId, { reason, version: 0 }))
        .status,
    ).toBe(404);
    expect(t.repository.snapshots).toEqual([]);
  });

  it('refuses every write on a closed Project', async () => {
    const closed = setup('CLOSED');
    closed.repository.flag.status = 'AWAITING_EXPLANATION';
    const calls = [
      post(closed.server, `/flags/${flagId}/confirm`, instructorId, { reason, version: 0 }),
      post(closed.server, `/flags/${flagId}/reject`, instructorId, { reason, version: 0 }),
      post(closed.server, `/flags/${flagId}/reopen`, instructorId, { reason, version: 0 }),
      post(closed.server, `/flags/${flagId}/request-explanation`, instructorId, {
        content: 'Please explain',
        version: 0,
      }),
      post(closed.server, `/flags/${flagId}/explanations`, aliceUser, { content: 'x' }),
    ];
    for (const res of await Promise.all(calls)) {
      expect(res.status).toBe(409);
      expect(res.body.error.details.reason).toBe('PROJECT_CLOSED');
    }
    expect(closed.repository.snapshots).toEqual([]);
    expect((await get(closed.server, `/flags/${flagId}`, instructorId)).status).toBe(200);
  });
});
