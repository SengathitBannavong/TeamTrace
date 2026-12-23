import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import type { GitChanges } from '../subsystem/github/IGitSource.js';
import {
  PERIOD,
  buildIntegrationApp,
  eventually,
  type Account,
  type IntegrationApp,
} from './testing/integrationApp.js';

// T34 · Flow 2: UC15 Sync GitHub data → UC16 Analyse contribution → UC18 Review Contribution Flag.
// GitHub is mocked by FakeGitSource; the sync's completion event starts the analysis (ADR 0005).

const at = (day: string) => new Date(`${day}T03:00:00Z`);
const commit = (
  sha: string,
  login: string | null,
  day: string,
  linesChanged: number,
  isMerge = false,
) => ({
  sha,
  authorEmail: `${login ?? 'ghost'}@users.noreply.github.com`,
  authorLogin: login,
  authoredAt: at(day),
  linesChanged,
  isMerge,
});

// Lan and Minh commit on three days each and review each other's PR. Carol's only activity is a
// merge commit and a commit before the term: neither counts (BR-25).
const GITHUB: GitChanges = {
  commits: [
    commit('a1', 'lan', '2026-09-14', 60),
    commit('a2', 'lan', '2026-09-15', 60),
    commit('a3', 'lan', '2026-09-16', 60),
    commit('b1', 'minh', '2026-09-14', 50),
    commit('b2', 'minh', '2026-09-17', 50),
    commit('b3', 'minh', '2026-09-18', 50),
    commit('c1', 'carol', '2026-09-20', 900, true),
    commit('c0', 'carol', '2026-08-20', 300),
    commit('g1', 'unknown-bot', '2026-09-19', 10),
  ],
  pullRequests: [
    { number: 1, authorLogin: 'lan', openedAt: at('2026-09-16') },
    { number: 2, authorLogin: 'minh', openedAt: at('2026-09-18') },
  ],
  reviews: [
    { githubReviewId: 9001, prNumber: 1, reviewerLogin: 'minh', submittedAt: at('2026-09-17') },
    { githubReviewId: 9002, prNumber: 2, reviewerLogin: 'lan', submittedAt: at('2026-09-19') },
    { githubReviewId: 9003, prNumber: 1, reviewerLogin: 'lan', submittedAt: at('2026-09-17') },
  ],
};

let t: IntegrationApp;
const api = (method: 'get' | 'post', path: string, as?: Account) => {
  const req = request(t.app)[method](`/api/v1${path}`);
  return as ? req.set('Cookie', as.cookie) : req;
};

// Five Done Tasks of 3 points (BR-19: enough for flags): Lan 2, Minh 2, Carol 1.
async function seedDoneTasks() {
  const done = [t.leader, t.leader, t.minh, t.minh, t.carol];
  for (const assignee of done) {
    const task = await t.tasks.create({
      groupId: t.groupId,
      title: `Task for ${assignee.name}`,
      description: null,
      deadline: new Date('2026-10-20T16:59:59Z'),
      complexityPoints: 3,
      assigneeMemberId: assignee.memberId,
    });
    const confirmer = assignee === t.leader ? t.minh : t.leader;
    for (const [from, to, actor] of [
      ['TODO', 'IN_PROGRESS', assignee],
      ['IN_PROGRESS', 'IN_REVIEW', assignee],
      ['IN_REVIEW', 'DONE', confirmer],
    ] as const) {
      await t.tasks.applyTransition({
        taskId: task.id,
        from,
        to,
        actorId: actor.id,
        at: new Date('2026-09-25T03:00:00Z'),
        reason: null,
      });
    }
  }
}

async function syncAndAnalyse(as: Account = t.leader) {
  const runsBefore = t.analysisStore.runs.length;
  const sync = await api('post', `/groups/${t.groupId}/repository/sync`, as);
  expect(sync.status).toBe(202);
  expect(sync.body).toEqual({ syncRunId: expect.any(String), status: 'RUNNING' });
  await eventually(
    () =>
      t.analysisStore.runs.length > runsBefore &&
      t.analysisStore.runs.at(-1)?.status === 'SUCCEEDED',
  );
  return sync.body.syncRunId as string;
}

async function carolFlag() {
  const list = await api('get', `/projects/${t.projectId}/flags`, t.instructor);
  expect(list.status).toBe(200);
  expect(list.body.flags).toHaveLength(1);
  return list.body.flags[0];
}

const REASON = 'Checked the commits and the board: no own work since the start of term.';

beforeEach(async () => {
  t = await buildIntegrationApp(GITHUB);
  await seedDoneTasks();
});

describe('Flow 2: GitHub sync → contribution analysis → Instructor decision on the flag', () => {
  it('syncs commits, PRs and reviews, raises a flag and records who confirmed it, when and why', async () => {
    const syncRunId = await syncAndAnalyse();

    expect(t.git.runs).toEqual([
      expect.objectContaining({
        id: syncRunId,
        trigger: 'MANUAL',
        status: 'SUCCEEDED',
        error: null,
      }),
    ]);
    expect(t.github.fetchRequests).toHaveLength(1);
    // The first sync reads from the Project start (00:00 in Vietnam = 17:00Z the day before).
    expect(t.github.fetchRequests[0].window.since).toEqual(
      new Date(PERIOD.startDate.getTime() - 7 * 3600_000),
    );
    expect(t.git.commits.map((c) => c.sha)).toEqual(GITHUB.commits.map((c) => c.sha));
    expect(t.git.pullRequests).toHaveLength(2);
    expect(t.git.reviews).toHaveLength(3);
    expect(t.analysisStore.runs).toEqual([
      expect.objectContaining({ trigger: 'SCHEDULED', triggeredBy: null, status: 'SUCCEEDED' }),
    ]);

    const repository = await api('get', `/groups/${t.groupId}/repository`, t.leader);
    expect(repository.body).toMatchObject({
      fullName: 'hust-it4490/team-alpha',
      linkStatus: 'ACTIVE',
      lastRun: { status: 'SUCCEEDED', error: null },
      lastSyncedAt: expect.any(String),
    });
    // One unattributed commit among seven in-term non-merge commits (BR-26).
    expect(repository.body.unattributedRatio).toBeCloseTo(1 / 7);

    const report = await api('get', `/projects/${t.projectId}/report`, t.instructor);
    const rows = report.body.groups[0].members;
    const row = (a: Account) => rows.find((m: { memberId: string }) => m.memberId === a.memberId);
    expect(report.body.groups[0].excludedIndicators).toEqual(['I6']);
    // Lan's review of her own PR does not count, so I5 is 1 review each for Lan and Minh.
    expect(row(t.leader).indicators.I3).toBeCloseTo(1.5);
    expect(row(t.leader).indicators.I4).toBeCloseTo(180 / 110);
    expect(row(t.leader).indicators.I5).toBeCloseTo(1.5);
    expect(row(t.carol).indicators).toMatchObject({ I2: 1, I3: 0, I4: 0, I5: 0 });
    expect(row(t.carol).indicators.I1).toBeCloseTo(0.6);

    const flag = await carolFlag();
    expect(flag).toMatchObject({
      memberId: t.carol.memberId,
      userId: t.carol.id,
      studentName: 'Carol Member',
      status: 'OPEN',
      source: 'RULE',
      version: 0,
    });
    expect(flag.contributionScore).toBeCloseTo(0.375);
    expect(flag.explanation).toMatch(/^Contribution Score 0\.3\d, dưới ngưỡng 0\.5$/);

    const before = Date.now();
    const confirm = await api('post', `/flags/${flag.id}/confirm`, t.instructor).send({
      reason: REASON,
      version: 0,
    });
    const after = Date.now();
    expect(confirm.status).toBe(200);
    expect(confirm.body.flag).toMatchObject({ id: flag.id, status: 'CONFIRMED', version: 1 });

    const detail = await api('get', `/flags/${flag.id}`, t.instructor);
    expect(detail.status).toBe(200);
    const [raised, decided] = detail.body.events;
    expect(raised).toMatchObject({ fromStatus: null, toStatus: 'OPEN', actorName: null });
    expect(decided).toMatchObject({
      fromStatus: 'OPEN',
      toStatus: 'CONFIRMED',
      actorName: 'Thầy Hùng',
      reason: REASON,
    });
    expect(decided.contributionScore).toBeCloseTo(0.375);
    const decidedAt = Date.parse(decided.occurredAt);
    expect(decidedAt).toBeGreaterThanOrEqual(before);
    expect(decidedAt).toBeLessThanOrEqual(after);

    // Rule 4: who, when, why and the Indicators the Instructor saw are stored with the decision.
    const stored = t.analysisStore.eventsOf(flag.id).at(-1)!;
    expect(stored.actorId).toBe(t.instructor.id);
    expect(stored.indicators.map((i) => i.code)).toEqual(['I1', 'I2', 'I3', 'I4', 'I5']);
    expect(stored.indicators.find((i) => i.code === 'I3')!.value).toBe(0);
    expect(t.groups.freeRiders).toEqual(new Set([t.carol.memberId])); // BR-22

    const studentView = await api('get', '/me/flags', t.carol);
    expect(studentView.body.flags).toEqual([
      expect.objectContaining({ id: flag.id, status: 'CONFIRMED' }),
    ]);
    const memberReport = await api(
      'get',
      `/groups/${t.groupId}/members/${t.carol.memberId}/report`,
      t.instructor,
    );
    expect(memberReport.body.flags[0].decision).toMatchObject({
      status: 'CONFIRMED',
      actorName: 'Thầy Hùng',
      reason: REASON,
      occurredAt: decided.occurredAt,
    });
    await eventually(() => t.notifications.rows.some((n) => n.type === 'FLAG_DECIDED'));
    const inbox = await api('get', '/notifications', t.carol);
    expect(inbox.body.notifications).toEqual([
      expect.objectContaining({
        type: 'FLAG_DECIDED',
        content: 'Giảng viên đã xác nhận cờ đóng góp của bạn.',
      }),
    ]);

    // Rule 4: a new sync and analysis never change a decided flag.
    await syncAndAnalyse(t.instructor);
    expect(t.analysisStore.runs).toHaveLength(2);
    const again = await api('get', `/flags/${flag.id}`, t.instructor);
    expect(again.body.flag).toMatchObject({ status: 'CONFIRMED', version: 1 });
    expect(again.body.events).toHaveLength(2);
    expect(t.analysisStore.flags).toHaveLength(1);
  });

  it('records a rejection with its reason and does not raise the same flag again (BR-21)', async () => {
    await syncAndAnalyse();
    const flag = await carolFlag();

    const reject = await api('post', `/flags/${flag.id}/reject`, t.instructor).send({
      reason: 'Carol paired with Lan on the login module; agreed in class.',
      version: 0,
    });
    expect(reject.status).toBe(200);
    expect(reject.body.flag).toMatchObject({ status: 'REJECTED', version: 1 });

    const detail = await api('get', `/flags/${flag.id}`, t.instructor);
    expect(detail.status).toBe(200);
    const decision = {
      fromStatus: 'OPEN',
      toStatus: 'REJECTED',
      actorName: 'Thầy Hùng',
      reason: 'Carol paired with Lan on the login module; agreed in class.',
      occurredAt: expect.any(String),
    };
    expect(detail.body.events.at(-1)).toMatchObject(decision);
    // The Student learns the decision, not the Instructor's note.
    const own = await api('get', `/flags/${flag.id}`, t.carol);
    expect(own.body.events.at(-1)).toMatchObject({ ...decision, reason: null });
    expect(t.groups.freeRiders.size).toBe(0);

    await api('post', `/projects/${t.projectId}/analysis-runs`, t.instructor).expect(202);
    await eventually(() => t.analysisStore.runs.at(-1)?.status === 'SUCCEEDED');
    expect(t.analysisStore.runs).toHaveLength(2);
    expect(t.analysisStore.flags.map((f) => f.status)).toEqual(['REJECTED']);
  });

  it('lets only the Group Leader or an Instructor sync, and only a Project Instructor decide', async () => {
    const sync = `/groups/${t.groupId}/repository/sync`;
    expect((await api('post', sync, t.minh)).status).toBe(403);
    expect((await api('post', sync, t.outsider)).status).toBe(404);
    expect((await api('post', sync)).status).toBe(401);
    expect(t.git.runs).toEqual([]);
    expect(t.github.fetchRequests).toEqual([]);

    await syncAndAnalyse();
    const flag = await carolFlag();
    const confirm = (as?: Account, body: object = { reason: REASON, version: 0 }) =>
      api('post', `/flags/${flag.id}/confirm`, as).send(body);

    expect((await confirm(t.carol)).status).toBe(403);
    expect((await confirm(t.leader)).status).toBe(403);
    expect((await confirm(t.otherInstructor)).status).toBe(404);
    expect((await confirm()).status).toBe(401);
    // BR-29: the Leader may not even learn the flag exists.
    expect((await api('get', `/flags/${flag.id}`, t.leader)).status).toBe(404);
    expect((await api('get', `/projects/${t.projectId}/flags`, t.otherInstructor)).status).toBe(
      404,
    );

    const short = await confirm(t.instructor, { reason: 'too short', version: 0 });
    expect(short.status).toBe(400);
    expect(short.body.error.code).toBe('VALIDATION_ERROR');

    const stale = await confirm(t.instructor, { reason: REASON, version: 3 });
    expect(stale.status).toBe(409);
    expect(stale.body.error.code).toBe('VERSION_CONFLICT');

    expect(t.analysisStore.flags[0]).toMatchObject({ status: 'OPEN', version: 0 });
    expect(t.analysisStore.eventsOf(flag.id)).toHaveLength(1);
    expect(t.groups.freeRiders.size).toBe(0);

    await confirm(t.instructor).expect(200);
    const twice = await confirm(t.instructor, { reason: REASON, version: 1 });
    expect(twice.status).toBe(409);
    expect(twice.body.error.code).toBe('INVALID_TRANSITION');
  });

  it('refuses a decision once the Project is closed (BR-27)', async () => {
    await syncAndAnalyse();
    const flag = await carolFlag();
    t.projectState.status = 'CLOSED';

    const res = await api('post', `/flags/${flag.id}/confirm`, t.instructor).send({
      reason: REASON,
      version: 0,
    });
    expect(res.status).toBe(409);
    expect(res.body.error.details.reason).toBe('PROJECT_CLOSED');
    expect(t.analysisStore.flags[0].status).toBe('OPEN');
  });

  it('records a failed sync on a GitHub rate limit, stores nothing and runs no analysis', async () => {
    t.github.setFailure('rate-limit');

    await syncAndAnalyseExpectingFailure();
    expect(t.git.runs[0]).toMatchObject({ status: 'FAILED', error: 'GitHub rate limit exceeded' });
    expect(t.git.commits).toEqual([]);
    expect(t.analysisStore.runs).toEqual([]);
    const repository = await api('get', `/groups/${t.groupId}/repository`, t.instructor);
    expect(repository.body).toMatchObject({
      linkStatus: 'ACTIVE',
      lastSyncedAt: null,
      lastRun: { status: 'FAILED', error: 'GitHub rate limit exceeded' },
    });

    // The next sync starts over from the Project start, since none succeeded.
    t.github.setFailure();
    await syncAndAnalyse();
    expect(t.git.commits).toHaveLength(GITHUB.commits.length);
    expect((await carolFlag()).status).toBe('OPEN');
  });

  it('marks the repository ACCESS_LOST when the GitHub App loses access', async () => {
    t.github.setFailure('access-lost');

    await syncAndAnalyseExpectingFailure();
    expect(t.git.runs[0]).toMatchObject({ status: 'FAILED', error: 'access lost' });
    expect(t.repositoryLink.id).toBe(t.git.links.rows[0].id);
    expect(t.git.links.rows[0].linkStatus).toBe('ACCESS_LOST');
    await eventually(() => t.notifications.rows.length > 0);
    expect(t.notifications.rows).toMatchObject([
      { userId: t.leader.id, type: 'REPO_ACCESS_LOST', link: `/groups/${t.groupId}/repository` },
    ]);
    expect(t.analysisStore.runs).toEqual([]);
    const again = await api('post', `/groups/${t.groupId}/repository/sync`, t.leader);
    expect(again.status).toBe(404);
  });
});

async function syncAndAnalyseExpectingFailure() {
  const sync = await api('post', `/groups/${t.groupId}/repository/sync`, t.leader);
  expect(sync.status).toBe(202);
  await eventually(() => t.git.runs[0]?.status === 'FAILED');
}
