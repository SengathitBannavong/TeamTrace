import cookieParser from 'cookie-parser';
import express from 'express';
import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { EventBus } from '../../common/event/EventBus.js';
import { FlagRaisedEvent } from '../../common/event/FlagRaisedEvent.js';
import { GitSyncCompletedEvent } from '../../common/event/GitSyncCompletedEvent.js';
import { SESSION_COOKIE } from '../../common/http/AuthMiddleware.js';
import { AppError, errorHandler } from '../../common/http/errors.js';
import type { IAnomalyDetector } from '../../subsystem/anomaly/IAnomalyDetector.js';
import type { INotificationRepository } from '../identity/repository/NotificationRepository.js';
import type { IAuthService, User } from '../identity/service/AuthService.js';
import { NotificationListener } from '../identity/service/NotificationListener.js';
import type { ProjectRoster } from '../project/service/GroupService.js';
import type { TaskSnapshot } from '../task/service/TaskQuery.js';
import { analysisRouter } from './controller/AnalysisController.js';
import type { AnalysisRun } from './domain/AnalysisRun.js';
import type { AnalysisOutput } from './engine/analysisEngine.js';
import type { ExistingFlag } from './engine/flagLifecycle.js';
import type { IAnalysisRepository } from './repository/AnalysisRepository.js';
import { AnalysisTriggerListener } from './service/AnalysisTriggerListener.js';
import { ContributionAnalysisService } from './service/ContributionAnalysisService.js';

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const projectId = id(1);
const groupId = id(2);
const [instructorId, otherInstructorId, studentId, outsiderId] = [id(10), id(11), id(12), id(13)];
const [aliceUser, bobUser, carolUser] = [id(20), id(21), id(22)];
const [alice, bob, carol] = [id(30), id(31), id(32)];
const NOW = new Date('2026-10-12T03:00:00Z');

class FakeAnalysisRepository implements IAnalysisRepository {
  readonly runs: AnalysisRun[] = [];
  readonly saved: AnalysisOutput[] = [];
  readonly failures: string[] = [];
  flags: ExistingFlag[] = [];
  loadError: Error | null = null;
  gate: Promise<void> | null = null;

  async startRun(project: string): Promise<AnalysisRun> {
    if (this.runs.some((r) => r.projectId === project && r.status === 'RUNNING')) {
      throw new AppError('ALREADY_RUNNING', 'An analysis is already running for this Project');
    }
    const run: AnalysisRun = {
      id: id(100 + this.runs.length),
      projectId: project,
      status: 'RUNNING',
      mode: null,
      startedAt: NOW,
      finishedAt: null,
      newFlags: 0,
    };
    this.runs.push(run);
    return run;
  }
  async findRun(runId: string) {
    return this.runs.find((r) => r.id === runId) ?? null;
  }
  async loadExistingFlags() {
    await this.gate;
    if (this.loadError) throw this.loadError;
    return this.flags;
  }
  async saveRun(runId: string, _project: string, output: AnalysisOutput) {
    this.saved.push(output);
    const run = this.runs.find((r) => r.id === runId)!;
    run.status = 'SUCCEEDED';
    run.mode = output.mode;
    run.finishedAt = NOW;
    const actions = output.groups.flatMap((g) => g.actions);
    run.newFlags = actions.filter((a) => a.type === 'CREATE').length;
    return {
      newFlags: run.newFlags,
      dataChangedFlags: actions.filter((a) => a.type === 'NOTIFY_CHANGED').length,
    };
  }
  async failRun(runId: string, error: string) {
    this.runs.find((r) => r.id === runId)!.status = 'FAILED';
    this.failures.push(error);
  }

  async failInterruptedRuns() {
    return 0;
  }
  async findMemberResult() {
    return null;
  }
  async listMemberFlags() {
    return [];
  }
  async findProjectResults() {
    return null;
  }
  async listCurrentFlags() {
    return new Map();
  }
}

const task = (n: number, assigneeUserId: string, done: boolean): TaskSnapshot => ({
  id: id(200 + n),
  groupId,
  assigneeUserId,
  complexityPoints: 3,
  deadline: new Date('2026-10-01T00:00:00Z'),
  status: done ? 'DONE' : 'IN_PROGRESS',
  doneAt: done ? new Date('2026-09-30T00:00:00Z') : null,
  history: [],
});
const commit = (authorUserId: string, day: string) => ({
  groupId,
  authorUserId,
  day,
  linesChanged: 40,
  isMerge: false,
});

// Alice and Bob each finish 3 Tasks and commit on 3 days; Carol has one overdue Task and nothing else.
function setup(overrides: { status?: 'ACTIVE' | 'CLOSED' } = {}) {
  const roster: ProjectRoster = {
    status: overrides.status ?? 'ACTIVE',
    startDate: new Date('2026-09-01T00:00:00Z'),
    instructorUserIds: [instructorId],
    groups: [
      {
        groupId,
        members: [
          { memberId: alice, userId: aliceUser, status: 'ACTIVE' },
          { memberId: bob, userId: bobUser, status: 'ACTIVE' },
          { memberId: carol, userId: carolUser, status: 'ACTIVE' },
          { memberId: id(33), userId: studentId, status: 'LEFT' },
        ],
      },
    ],
  };
  const tasks = [
    ...[1, 2, 3].map((n) => task(n, aliceUser, true)),
    ...[4, 5, 6].map((n) => task(n, bobUser, true)),
    task(7, carolUser, false),
  ];
  const commits = [aliceUser, bobUser].flatMap((u) =>
    ['2026-09-10', '2026-09-11', '2026-09-12'].map((d) => commit(u, d)),
  );
  const repository = new FakeAnalysisRepository();
  const events = new EventBus();
  const raised: FlagRaisedEvent[] = [];
  events.subscribeAsync<FlagRaisedEvent>('analysis.flag.raised', async (e) => {
    raised.push(e);
  });
  const sent: { userIds: string[]; type: string; content: string; link: string }[] = [];
  const notifications = {
    createForUsers: async (userIds: string[], type: string, content: string, link: string) => {
      sent.push({ userIds, type, content, link });
    },
  } as unknown as INotificationRepository;
  new NotificationListener(notifications).subscribe(events);
  const detector: IAnomalyDetector = { detect: () => [] };
  const service = new ContributionAnalysisService(
    repository,
    {
      getRoster: async (p) => (p === projectId ? roster : null),
      getMemberProfile: async () => null,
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
    { getTasksForAnalysis: async () => tasks, getMemberTasks: async () => [] },
    {
      getCommits: async () => commits,
      getReviews: async () => [],
      getMemberActivity: async () => ({ commits: [], reviews: [] }),
    },
    { getClosedRoundRatings: async () => [], getReceivedReviews: async () => [] },
    detector,
    events,
    () => NOW,
  );
  return { service, repository, raised, sent };
}

const settled = async (repository: FakeAnalysisRepository, status = 'SUCCEEDED') => {
  await expect.poll(() => repository.runs.at(-1)?.status).toBe(status);
  await new Promise((resolve) => setTimeout(resolve, 0));
};

describe('ContributionAnalysisService', () => {
  it('runs in the background, flags the Student with no activity and notifies Instructors', async () => {
    const { service, repository, raised, sent } = setup();

    const run = await service.runAnalysis(projectId, 'MANUAL', instructorId);
    expect(run.status).toBe('RUNNING');
    await settled(repository);

    const output = repository.saved[0];
    expect(output.mode).toBe('RULES_ONLY_FEW_STUDENTS');
    const created = output.groups[0].actions.filter((a) => a.type === 'CREATE');
    expect(created.map((a) => a.type === 'CREATE' && a.candidate.memberId)).toEqual([carol]);
    expect(raised).toHaveLength(1);
    expect(raised[0]).toMatchObject({ projectId, newFlags: 1, instructorUserIds: [instructorId] });
    expect(sent).toEqual([
      {
        userIds: [instructorId],
        type: 'FLAG_RAISED',
        content: 'Có 1 cờ đóng góp mới cần xem xét.',
        link: `/instructor/projects/${projectId}/flags`,
      },
    ]);
    expect((await service.getRun(run.id, instructorId)).newFlags).toBe(1);
  });

  it('lets the system start a SCHEDULED run without an actor', async () => {
    const { service, repository } = setup();
    await service.runAnalysis(projectId, 'SCHEDULED');
    await settled(repository);
    expect(repository.runs).toHaveLength(1);
  });

  it('refuses a second run while one is RUNNING', async () => {
    const { service, repository } = setup();
    let release = () => {};
    repository.gate = new Promise((resolve) => (release = resolve));
    await service.runAnalysis(projectId, 'MANUAL', instructorId);
    await expect(service.runAnalysis(projectId, 'MANUAL', instructorId)).rejects.toMatchObject({
      code: 'ALREADY_RUNNING',
    });
    release();
    await settled(repository);
  });

  it('refuses a closed Project', async () => {
    const { service } = setup({ status: 'CLOSED' });
    await expect(service.runAnalysis(projectId, 'MANUAL', instructorId)).rejects.toMatchObject({
      code: 'CONFLICT',
      details: { reason: 'PROJECT_CLOSED' },
    });
  });

  it('allows only a Project Instructor to start or read a manual run', async () => {
    const { service, repository } = setup();
    await expect(service.runAnalysis(projectId, 'MANUAL', otherInstructorId)).rejects.toMatchObject(
      { code: 'NOT_FOUND' },
    );
    await expect(service.runAnalysis(projectId, 'MANUAL', studentId)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    });
    await expect(service.runAnalysis(id(99), 'SCHEDULED')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    const run = await service.runAnalysis(projectId, 'MANUAL', instructorId);
    await settled(repository);
    await expect(service.getRun(run.id, studentId)).rejects.toMatchObject({ code: 'FORBIDDEN' });
    await expect(service.getRun(run.id, outsiderId)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('marks the run FAILED when the analysis throws and publishes nothing', async () => {
    const { service, repository, raised } = setup();
    repository.loadError = new Error('database down');
    await service.runAnalysis(projectId, 'MANUAL', instructorId);
    await settled(repository, 'FAILED');
    expect(repository.failures).toEqual(['database down']);
    expect(raised).toHaveLength(0);
    // the failed run no longer blocks a new one
    repository.loadError = null;
    await service.runAnalysis(projectId, 'MANUAL', instructorId);
    await settled(repository);
  });
});

describe('AnalysisTriggerListener', () => {
  it('runs a SCHEDULED analysis after each sync and ignores a run already in progress', async () => {
    const calls: string[] = [];
    let error: AppError | null = null;
    const listener = new AnalysisTriggerListener({
      runAnalysis: async (project, trigger) => {
        calls.push(`${project}:${trigger}`);
        if (error) throw error;
        return {} as AnalysisRun;
      },
    });
    const events = new EventBus();
    listener.subscribe(events);

    await events.publishAsync(new GitSyncCompletedEvent(projectId, id(50), id(51)));
    error = new AppError('ALREADY_RUNNING', 'busy');
    await events.publishAsync(new GitSyncCompletedEvent(projectId, id(50), id(52)));
    error = new AppError('CONFLICT', 'closed', { reason: 'PROJECT_CLOSED' });
    await events.publishAsync(new GitSyncCompletedEvent(projectId, id(50), id(53)));

    expect(calls).toEqual([
      `${projectId}:SCHEDULED`,
      `${projectId}:SCHEDULED`,
      `${projectId}:SCHEDULED`,
    ]);
    error = new AppError('INTERNAL', 'boom');
    await expect(listener.handle(projectId)).rejects.toThrow('boom');
  });
});

describe('analysis-runs endpoints', () => {
  function app() {
    const { service, repository } = setup();
    const accounts = new Map<string, User>(
      [
        [instructorId, 'INSTRUCTOR'],
        [otherInstructorId, 'INSTRUCTOR'],
        [studentId, 'STUDENT'],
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
    server.use('/api/v1', analysisRouter(service, auth));
    server.use(errorHandler);
    return { server, repository };
  }
  const as = (userId: string) => `${SESSION_COOKIE}=${userId}`;

  it('POST answers 202 then GET reports the finished run', async () => {
    const { server, repository } = app();
    const post = await request(server)
      .post(`/api/v1/projects/${projectId}/analysis-runs`)
      .set('Cookie', as(instructorId));
    expect(post.status).toBe(202);
    expect(post.body).toEqual({ analysisRunId: expect.any(String), status: 'RUNNING' });
    await settled(repository);

    const get = await request(server)
      .get(`/api/v1/analysis-runs/${post.body.analysisRunId}`)
      .set('Cookie', as(instructorId));
    expect(get.status).toBe(200);
    expect(get.body).toMatchObject({
      status: 'SUCCEEDED',
      mode: 'RULES_ONLY_FEW_STUDENTS',
      newFlags: 1,
    });
    expect(get.body.startedAt).toBeDefined();
    expect(get.body.finishedAt).toBeDefined();
  });

  it('POST answers 409 ALREADY_RUNNING, 403 and 404', async () => {
    const { server, repository } = app();
    const url = `/api/v1/projects/${projectId}/analysis-runs`;
    let release = () => {};
    repository.gate = new Promise((resolve) => (release = resolve));
    await request(server).post(url).set('Cookie', as(instructorId));
    const again = await request(server).post(url).set('Cookie', as(instructorId));
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_RUNNING');
    release();
    await settled(repository);

    expect((await request(server).post(url).set('Cookie', as(studentId))).status).toBe(403);
    expect((await request(server).post(url).set('Cookie', as(otherInstructorId))).status).toBe(404);
    expect((await request(server).post(url)).status).toBe(401);
    expect(
      (
        await request(server)
          .get(`/api/v1/analysis-runs/${id(999)}`)
          .set('Cookie', as(instructorId))
      ).status,
    ).toBe(404);
  });
});
