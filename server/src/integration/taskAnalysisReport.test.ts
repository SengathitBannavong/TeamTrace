import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  NO_ANALYSIS_YET,
  REPORT_NOTICE,
} from '../modules/analysis/service/ContributionAnalysisService.js';
import {
  buildIntegrationApp,
  eventually,
  type Account,
  type IntegrationApp,
} from './testing/integrationApp.js';

// T34 · Flow 1: UC10 Update Task status → UC16 Analyse contribution → UC17 View contribution report.
// Commits were synced earlier (I3, I4); the Task board supplies I1, I2. Carol finished nothing.

const ON_TIME = '2026-10-20T16:59:59Z';
const OVERDUE = '2026-10-05T16:59:59Z';

let t: IntegrationApp;
const api = (method: 'get' | 'post', path: string, as?: Account) => {
  const req = request(t.app)[method](`/api/v1${path}`);
  return as ? req.set('Cookie', as.cookie) : req;
};

async function createTask(assignee: Account, deadline: string) {
  const res = await api('post', `/groups/${t.groupId}/tasks`, t.leader).send({
    title: `Task for ${assignee.name}`,
    deadline,
    complexityPoints: 3,
    assigneeMemberId: assignee.memberId,
  });
  expect(res.status).toBe(201);
  return res.body.task.id as string;
}

async function move(taskId: string, action: string, as: Account, status: string) {
  const res = await api('post', `/tasks/${taskId}/${action}`, as);
  expect(res.status).toBe(200);
  expect(res.body.task.status).toBe(status);
}

async function finish(taskId: string, assignee: Account, confirmer: Account) {
  await move(taskId, 'start', assignee, 'IN_PROGRESS');
  await move(taskId, 'submit', assignee, 'IN_REVIEW');
  await move(taskId, 'confirm', confirmer, 'DONE');
}

async function runAnalysis() {
  const post = await api('post', `/projects/${t.projectId}/analysis-runs`, t.instructor);
  expect(post.status).toBe(202);
  expect(post.body.status).toBe('RUNNING');
  const runId = post.body.analysisRunId as string;
  let run: request.Response | undefined;
  await eventually(async () => {
    run = await api('get', `/analysis-runs/${runId}`, t.instructor);
    return run.body.status !== 'RUNNING';
  });
  return run!.body;
}

function seedSyncedCommits() {
  const commit = (login: string, day: string, linesChanged: number) => ({
    gitRepositoryId: t.repositoryLink.id,
    sha: `${login}-${day}`,
    authorEmail: `${login}@uni.edu`,
    authorLogin: login,
    authoredAt: new Date(`${day}T03:00:00Z`),
    linesChanged,
    isMerge: false,
  });
  t.git.commits.push(
    ...['2026-09-15', '2026-09-16', '2026-09-17'].map((d) => commit('lan', d, 40)),
    ...['2026-09-15', '2026-09-18', '2026-09-19'].map((d) => commit('minh', d, 40)),
    commit('carol', '2026-09-16', 5),
  );
}

// Minh 3 Tasks and Lan 2 Tasks Done on time (Lan's confirmed by Minh, BR-10); Carol's one Task is overdue.
async function workTheBoard() {
  const minhTasks = [
    await createTask(t.minh, ON_TIME),
    await createTask(t.minh, ON_TIME),
    await createTask(t.minh, ON_TIME),
  ];
  const lanTasks = [await createTask(t.leader, ON_TIME), await createTask(t.leader, ON_TIME)];
  const carolTask = await createTask(t.carol, OVERDUE);
  for (const id of minhTasks) await finish(id, t.minh, t.leader);
  for (const id of lanTasks) await finish(id, t.leader, t.minh);
  await move(carolTask, 'start', t.carol, 'IN_PROGRESS');
  return { minhTasks, lanTasks, carolTask };
}

beforeEach(async () => {
  t = await buildIntegrationApp();
  seedSyncedCommits();
});

describe('Flow 1: Task status → contribution analysis → contribution report', () => {
  it('turns Task activity into Indicators, a Contribution Score and a flag the Instructor sees', async () => {
    const { carolTask, minhTasks } = await workTheBoard();

    const detail = await api('get', `/tasks/${minhTasks[0]}`, t.instructor);
    expect(detail.status).toBe(200);
    expect(
      detail.body.history.map((h: { fromStatus: string; toStatus: string; actorId: string }) => [
        h.fromStatus,
        h.toStatus,
        h.actorId,
      ]),
    ).toEqual([
      ['TODO', 'IN_PROGRESS', t.minh.id],
      ['IN_PROGRESS', 'IN_REVIEW', t.minh.id],
      ['IN_REVIEW', 'DONE', t.leader.id],
    ]);
    expect(detail.body.task.doneAt).toBe('2026-10-12T03:00:00.000Z');

    const run = await runAnalysis();
    expect(run).toMatchObject({
      status: 'SUCCEEDED',
      mode: 'RULES_ONLY_FEW_STUDENTS',
      newFlags: 1,
    });
    expect(t.analysisStore.runs[0]).toMatchObject({
      trigger: 'MANUAL',
      triggeredBy: t.instructor.id,
    });

    const report = await api('get', `/projects/${t.projectId}/report`, t.instructor);
    expect(report.status).toBe(200);
    expect(report.body).toMatchObject({
      notice: REPORT_NOTICE,
      missingData: [],
      flagThresholdK: 0.5,
      analysisRun: { mode: 'RULES_ONLY_FEW_STUDENTS' },
    });
    const [group] = report.body.groups;
    // BR-15/16: no PR reviews and no closed Peer Review round, so I5 and I6 drop out.
    expect(group).toMatchObject({
      groupId: t.groupId,
      label: null,
      excludedIndicators: ['I5', 'I6'],
    });
    const row = (a: Account) =>
      group.members.find((m: { memberId: string }) => m.memberId === a.memberId);

    // Done points 9 / 6 / 0 against a Fair Share of 5; on-time 1 / 1 / 0 against 2/3.
    expect(row(t.minh).indicators.I1).toBeCloseTo(1.8);
    expect(row(t.leader).indicators.I1).toBeCloseTo(1.2);
    expect(row(t.carol).indicators.I1).toBe(0);
    expect(row(t.minh).indicators.I2).toBeCloseTo(1.5);
    expect(row(t.carol).indicators.I2).toBe(0);
    expect(row(t.carol).indicators.I3).toBeCloseTo(3 / 7);
    expect(row(t.carol).contributionScore).toBeCloseTo(0.105, 3);
    expect(row(t.leader).contributionScore).toBeGreaterThan(1);
    expect(row(t.carol).flag).toEqual({ id: expect.any(String), status: 'OPEN', source: 'RULE' });
    expect(row(t.minh).flag).toBeNull();
    expect(row(t.leader).flag).toBeNull();

    const member = await api(
      'get',
      `/groups/${t.groupId}/members/${t.carol.memberId}/report`,
      t.instructor,
    );
    expect(member.status).toBe(200);
    // ADR 0001: the explanation is built from the Indicator values.
    expect(member.body.flags).toHaveLength(1);
    expect(member.body.flags[0].explanation).toContain(
      'Contribution Score = 0.10 × Fair Share, dưới ngưỡng 0.5',
    );
    expect(member.body.flags[0].explanation).toContain(
      '4 trong số I1–I4 dưới ngưỡng 0.5: I1 = 0.00 × Fair Share, I2 = 0.00 × Fair Share',
    );
    expect(member.body.sources.tasks).toEqual([
      expect.objectContaining({ id: carolTask, status: 'IN_PROGRESS', doneAt: null }),
    ]);
    expect(member.body.sources.commits).toHaveLength(1);
    expect(member.body.peerReviews).toEqual([]);

    // NFR-13: activity per day, without a time.
    const activity = await api(
      'get',
      `/groups/${t.groupId}/activity?from=2026-09-15&to=2026-10-12`,
      t.instructor,
    );
    expect(activity.status).toBe(200);
    const day = (date: string) => activity.body.days.find((d: { date: string }) => d.date === date);
    expect(day('2026-10-12')).toEqual({ date: '2026-10-12', commits: 0, tasksDone: 5, reviews: 0 });
    expect(day('2026-09-15')).toEqual({ date: '2026-09-15', commits: 2, tasksDone: 0, reviews: 0 });

    const inbox = await api('get', '/notifications', t.instructor);
    expect(inbox.body.notifications).toEqual([
      expect.objectContaining({
        type: 'FLAG_RAISED',
        content: 'Có 1 cờ đóng góp mới cần xem xét.',
      }),
    ]);
  });

  it('re-analyses the Task status Carol changes afterwards and updates the same open flag', async () => {
    const { carolTask } = await workTheBoard();
    await runAnalysis();
    const [flag] = t.analysisStore.flags;

    await move(carolTask, 'submit', t.carol, 'IN_REVIEW');
    await move(carolTask, 'confirm', t.leader, 'DONE');
    const second = await runAnalysis();
    expect(second).toMatchObject({ status: 'SUCCEEDED', newFlags: 0 });

    const report = await api('get', `/projects/${t.projectId}/report`, t.instructor);
    const carol = report.body.groups[0].members.find(
      (m: { memberId: string }) => m.memberId === t.carol.memberId,
    );
    // 3 of 18 Done points against a Fair Share of 6; Done after the deadline, so still 0 on time.
    expect(carol.indicators.I1).toBeCloseTo(0.5);
    expect(carol.indicators.I2).toBe(0);
    expect(carol.flag).toEqual({ id: flag.id, status: 'OPEN', source: 'RULE' });
    expect(t.analysisStore.flags).toHaveLength(1);
    expect(flag.explanation).toContain('3 trong số I1–I4 dưới ngưỡng 0.5: I2 = 0.00 × Fair Share');
    expect(report.body.analysisRun.id).toBe(t.analysisStore.runs[1].id);
  });

  it('refuses Task status changes by the wrong person, in the wrong order or without a session', async () => {
    const carolTask = await createTask(t.carol, ON_TIME);
    const status = async (expected: number, path: string, as?: Account) =>
      expect((await api('post', `/tasks/${carolTask}/${path}`, as)).status).toBe(expected);

    await status(403, 'start', t.minh); // BR-10: only the assignee starts and submits
    await status(404, 'start', t.outsider);
    await status(401, 'start');
    const wrongOrder = await api('post', `/tasks/${carolTask}/submit`, t.carol);
    expect(wrongOrder.status).toBe(409);
    expect(wrongOrder.body.error.code).toBe('INVALID_TRANSITION');

    await move(carolTask, 'start', t.carol, 'IN_PROGRESS');
    await move(carolTask, 'submit', t.carol, 'IN_REVIEW');
    await status(403, 'confirm', t.carol); // never the assignee
    await status(403, 'confirm', t.minh); // the Leader confirms a member's Task

    const detail = await api('get', `/tasks/${carolTask}`, t.carol);
    expect(detail.body.task.status).toBe('IN_REVIEW');
    expect(detail.body.history).toHaveLength(2);
  });

  it('shows the report only by viewer rights (BR-29, NFR-12)', async () => {
    const empty = await api('get', `/projects/${t.projectId}/report`, t.instructor);
    expect(empty.body).toMatchObject({ analysisRun: null, missingData: [NO_ANALYSIS_YET] });

    await workTheBoard();
    const runs = `/projects/${t.projectId}/analysis-runs`;
    expect((await api('post', runs, t.leader)).status).toBe(403);
    expect((await api('post', runs, t.otherInstructor)).status).toBe(404);
    expect((await api('post', runs)).status).toBe(401);
    await runAnalysis();

    const projectReport = `/projects/${t.projectId}/report`;
    expect((await api('get', projectReport, t.leader)).status).toBe(403);
    expect((await api('get', projectReport, t.outsider)).status).toBe(404);
    expect((await api('get', projectReport, t.otherInstructor)).status).toBe(404);
    expect((await api('get', projectReport)).status).toBe(401);

    const leaderView = await api('get', `/groups/${t.groupId}/report`, t.leader);
    expect(leaderView.status).toBe(200);
    const carol = leaderView.body.members.find(
      (m: { memberId: string }) => m.memberId === t.carol.memberId,
    );
    expect(carol).toMatchObject({ contributionScore: null, flag: null });
    expect(Object.keys(carol.indicators)).toEqual(['I1', 'I2', 'I3', 'I4']);
    expect((await api('get', `/groups/${t.groupId}/report`, t.minh)).status).toBe(403);

    const carolReport = `/groups/${t.groupId}/members/${t.carol.memberId}/report`;
    expect((await api('get', carolReport, t.leader)).status).toBe(403);
    expect((await api('get', carolReport, t.outsider)).status).toBe(404);
    const own = await api('get', carolReport, t.carol);
    expect(own.status).toBe(200);
    expect(own.body.flags).toHaveLength(1);
    expect(own.body.peerReviews).toBeNull(); // NFR-11
  });

  it('marks the run FAILED when its results cannot be saved, and the report stays empty', async () => {
    await workTheBoard();
    t.analysisStore.saveError = new Error('connection reset');

    const failed = await runAnalysis();
    expect(failed).toMatchObject({ status: 'FAILED', newFlags: 0 });
    expect(t.analysisStore.runs[0].error).toBe('connection reset');
    const report = await api('get', `/projects/${t.projectId}/report`, t.instructor);
    expect(report.body).toMatchObject({ analysisRun: null, missingData: [NO_ANALYSIS_YET] });
    expect(t.analysisStore.flags).toEqual([]);
    expect(t.notifications.rows.filter((n) => n.type === 'FLAG_RAISED')).toEqual([]);

    expect(await runAnalysis()).toMatchObject({ status: 'SUCCEEDED', newFlags: 1 });
  });

  it('keeps a closed Project read-only: no status change and no new analysis (BR-27)', async () => {
    const carolTask = await createTask(t.carol, ON_TIME);
    t.projectState.status = 'CLOSED';

    const start = await api('post', `/tasks/${carolTask}/start`, t.carol);
    expect(start.status).toBe(409);
    expect(start.body.error.details.reason).toBe('PROJECT_CLOSED');
    const run = await api('post', `/projects/${t.projectId}/analysis-runs`, t.instructor);
    expect(run.status).toBe(409);
    expect(run.body.error.details.reason).toBe('PROJECT_CLOSED');
    expect(t.analysisStore.runs).toEqual([]);
  });
});
