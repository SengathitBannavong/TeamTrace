import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createPrisma, type PrismaClient } from '../common/persistence/prisma.js';
import { PrismaAnalysisRepository } from '../modules/analysis/repository/AnalysisRepository.js';
import { PrismaFlagRepository } from '../modules/analysis/repository/FlagRepository.js';
import { PrismaGitSyncRepository } from '../modules/git/repository/GitSyncRepository.js';
import { AlreadyInGroupError, GroupNameTakenError } from '../modules/project/domain/Group.js';
import { PrismaGroupRepository } from '../modules/project/repository/GroupRepository.js';
import { PrismaJoinRequestRepository } from '../modules/project/repository/JoinRequestRepository.js';
import { PrismaTaskRepository } from '../modules/task/repository/TaskRepository.js';

// Transactions, row locks and partial unique indexes, which the in-memory repositories cannot prove.
// Skipped by `npm test`; run with `npm run test:db`, which creates and drops an empty database.
const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)('repositories on PostgreSQL', () => {
  let prisma: PrismaClient;
  let sequence = 0;
  let projectId: string, groupId: string;
  let instructor: string, lan: string, minh: string;
  let lanMember: string, minhMember: string;

  const addUser = async (role = 'STUDENT') => {
    const data = { name: `User ${++sequence}`, email: `u${sequence}@test.local`, role };
    return (await prisma.app_user.create({ data: { ...data, password_hash: 'x' } })).id;
  };
  const addStudent = async () => {
    const id = await addUser();
    await prisma.project_member.create({
      data: { project_id: projectId, user_id: id, data_notice_confirmed_at: new Date() },
    });
    return id;
  };
  const addMember = async (userId: string, isLeader = false) =>
    (
      await prisma.group_member.create({
        data: { group_id: groupId, user_id: userId, is_leader: isLeader },
      })
    ).id;
  const activeGroupsOf = (userId: string) =>
    prisma.group_member.count({ where: { user_id: userId, status: 'ACTIVE' } });

  beforeAll(async () => {
    prisma = createPrisma(url!);
    if (await prisma.app_user.count()) {
      throw new Error('TEST_DATABASE_URL already holds data; these tests need an empty database');
    }
  });
  afterAll(() => prisma?.$disconnect());

  beforeEach(async () => {
    const project = await prisma.project.create({
      data: {
        name: 'Project',
        term: '20261',
        course_code: 'IT4490',
        class_code: '157240',
        start_date: new Date('2026-09-07'),
        end_date: new Date('2026-12-13'),
        join_code: String(++sequence).padStart(8, '0'),
      },
    });
    projectId = project.id;
    instructor = await addUser('INSTRUCTOR');
    lan = await addStudent();
    minh = await addStudent();
    groupId = (
      await prisma.student_group.create({ data: { project_id: projectId, name: 'Group 1' } })
    ).id;
    lanMember = await addMember(lan, true);
    minhMember = await addMember(minh);
  });

  describe('Task', () => {
    const newTask = () =>
      new PrismaTaskRepository(prisma).create({
        groupId,
        title: 'Login form',
        description: null,
        deadline: new Date('2026-10-20T16:59:59Z'),
        complexityPoints: 3,
        assigneeMemberId: minhMember,
      });
    const change = (taskId: string, from: string, to: string, at: Date, actorId = minh) =>
      ({ taskId, from, to, at, actorId, reason: null }) as Parameters<
        PrismaTaskRepository['applyTransition']
      >[0];

    it('keeps done_at and one history row per step on the way to Done', async () => {
      const tasks = new PrismaTaskRepository(prisma);
      const { id } = await newTask();
      const doneAt = new Date('2026-10-12T09:00:00Z');
      await tasks.applyTransition(
        change(id, 'TODO', 'IN_PROGRESS', new Date('2026-10-10T09:00:00Z')),
      );
      await tasks.applyTransition(
        change(id, 'IN_PROGRESS', 'IN_REVIEW', new Date('2026-10-11T09:00:00Z')),
      );
      await tasks.applyTransition(change(id, 'IN_REVIEW', 'DONE', doneAt, lan));

      expect(await tasks.findById(id)).toMatchObject({
        status: 'DONE',
        doneAt,
        assignee: { memberId: minhMember, userId: minh },
      });
      const log = await prisma.task_status_log.findMany({
        where: { task_id: id },
        orderBy: { changed_at: 'asc' },
      });
      expect(log.map((row) => [row.from_status, row.to_status, row.actor_id])).toEqual([
        ['TODO', 'IN_PROGRESS', minh],
        ['IN_PROGRESS', 'IN_REVIEW', minh],
        ['IN_REVIEW', 'DONE', lan],
      ]);
    });

    it('applies a status change once when two arrive together', async () => {
      const tasks = new PrismaTaskRepository(prisma);
      const { id } = await newTask();
      const start = () => tasks.applyTransition(change(id, 'TODO', 'IN_PROGRESS', new Date()));
      // Holding the row makes both changes wait at the same point, so the order of arrival cannot hide a lost lock.
      let both = Promise.resolve<unknown[]>([]);
      await prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT id FROM task WHERE id = ${id}::uuid FOR UPDATE`;
        both = Promise.all([start(), start()]);
        await new Promise((resolve) => setTimeout(resolve, 200));
      });

      expect((await both).filter(Boolean)).toHaveLength(1);
      expect(await prisma.task_status_log.count({ where: { task_id: id } })).toBe(1);
    });
  });

  describe('Group', () => {
    it('refuses a duplicate name and keeps the pending join request it had cancelled', async () => {
      const student = await addStudent();
      const { id } = await new PrismaJoinRequestRepository(prisma).createPending(groupId, student);

      await expect(
        new PrismaGroupRepository(prisma).createWithLeader(projectId, 'Group 1', student),
      ).rejects.toBeInstanceOf(GroupNameTakenError);
      expect(await activeGroupsOf(student)).toBe(0);
      expect(await prisma.join_request.findUnique({ where: { id } })).toMatchObject({
        status: 'PENDING',
      });
    });

    it('moves leadership and always leaves one Group Leader', async () => {
      const groups = new PrismaGroupRepository(prisma);
      expect(await groups.transferLeader(groupId, lan, minh)).toBe('TRANSFERRED');
      expect(await groups.transferLeader(groupId, lan, minh)).toBe('NOT_MEMBER');

      const leaders = await prisma.group_member.findMany({
        where: { group_id: groupId, is_leader: true },
      });
      expect(leaders.map((row) => row.user_id)).toEqual([minh]);
    });

    it('puts a Student in one Group when two Leaders approve at once (BR-01)', async () => {
      const requests = new PrismaJoinRequestRepository(prisma);
      const student = await addStudent();
      const second = await new PrismaGroupRepository(prisma).createWithLeader(
        projectId,
        'Group 2',
        await addStudent(),
      );
      const targets = [
        { group: groupId, leader: lan },
        { group: second.group.id, leader: second.group.leaderId },
      ];
      const pending = await Promise.all(
        targets.map(({ group }) => requests.createPending(group, student)),
      );
      const results = await Promise.allSettled(
        targets.map(({ group, leader }, i) =>
          requests.approveRequest(pending[i].id, group, student, leader),
        ),
      );

      expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
      const winner = results.findIndex((result) => result.status === 'fulfilled');
      expect(results[1 - winner]).toMatchObject({
        reason: expect.any(AlreadyInGroupError),
      });
      expect(await activeGroupsOf(student)).toBe(1);
      expect(await requests.findById(pending[winner].id)).toMatchObject({
        status: 'APPROVED',
        decidedBy: targets[winner].leader,
        decidedAt: expect.any(Date),
      });
      expect(await requests.findById(pending[1 - winner].id)).toMatchObject({ status: 'PENDING' });
    });
  });

  describe('Analysis and flags', () => {
    it('refuses a second analysis while one is running', async () => {
      const analysis = new PrismaAnalysisRepository(prisma);
      const start = () => analysis.startRun(projectId, 'MANUAL', instructor);
      const results = await Promise.allSettled([start(), start()]);

      expect(results.map((result) => result.status).sort()).toEqual(['fulfilled', 'rejected']);
      expect(results.find((result) => result.status === 'rejected')).toMatchObject({
        reason: { code: 'ALREADY_RUNNING' },
      });
    });

    it('stores one decision per flag version, with its reason and Indicator snapshot', async () => {
      const flags = new PrismaFlagRepository(prisma);
      const { id } = await prisma.contribution_flag.create({
        data: { group_member_id: lanMember, source: 'RULE', explanation: 'I1 = 0.2' },
      });
      const decide = (to: 'CONFIRMED' | 'REJECTED') =>
        flags.transition({
          flagId: id,
          version: 0,
          from: 'OPEN',
          to,
          actorId: instructor,
          reason: 'Checked with the whole Group',
          score: 0.313,
          indicators: [
            { code: 'I1', value: 0.2 },
            { code: 'I3', value: 0.425 },
          ],
        });
      expect(await decide('CONFIRMED')).toBe(true);
      expect(await decide('REJECTED')).toBe(false);

      expect(await flags.findById(id)).toMatchObject({ status: 'CONFIRMED', version: 1 });
      expect(await flags.listEvents(id)).toMatchObject([
        { toStatus: 'CONFIRMED', reason: 'Checked with the whole Group', contributionScore: 0.313 },
      ]);
      const snapshot = await prisma.flag_event_indicator.findMany({
        where: { flag_event: { flag_id: id } },
        orderBy: { indicator_code: 'asc' },
      });
      expect(snapshot.map((row) => [row.indicator_code, Number(row.value)])).toEqual([
        ['I1', 0.2],
        ['I3', 0.425],
      ]);
    });
  });

  it('stores commits, pull requests and reviews once when a sync repeats', async () => {
    const sync = new PrismaGitSyncRepository(prisma);
    const repository = await prisma.git_repository.create({
      data: { group_id: groupId, github_repo_id: 1n, full_name: 'group/app' },
    });
    const at = new Date('2026-10-10T09:00:00Z');
    const commit = (sha: string) => ({
      sha: sha.repeat(40),
      authorEmail: 'lan@test.local',
      authorLogin: 'lan',
      authoredAt: at,
      linesChanged: 40,
      isMerge: false,
    });
    const pullRequests = [{ number: 7, authorLogin: 'lan', openedAt: at }];
    const reviews = [{ githubReviewId: 9001, prNumber: 7, reviewerLogin: 'minh', submittedAt: at }];
    await sync.saveChanges(repository.id, { commits: [commit('a')], pullRequests, reviews });
    await sync.saveChanges(repository.id, {
      commits: [commit('a'), commit('b')],
      pullRequests,
      reviews,
    });

    const where = { git_repository_id: repository.id };
    expect(await sync.knownShas(repository.id)).toEqual(new Set(['a'.repeat(40), 'b'.repeat(40)]));
    expect(await prisma.git_commit.count({ where })).toBe(2);
    expect(await prisma.pull_request.count({ where })).toBe(1);
    expect(await prisma.pr_review.count({ where: { pull_request: where } })).toBe(1);
  });
});
