import { randomUUID } from 'node:crypto';
import type express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import { SESSION_COOKIE } from '../../common/http/AuthMiddleware.js';
import { HealthService } from '../health/service/HealthService.js';
import { AuthService, type Role } from '../identity/service/AuthService.js';
import { JwtTokenService } from '../identity/service/TokenService.js';
import { UserService } from '../identity/service/UserService.js';
import { FakeHasher, InMemoryUserRepository } from '../identity/testing/fakes.js';
import { autoCloseCutoff, sortForList, type ProjectDetail } from './domain/ProjectConfig.js';
import { ProjectService } from './service/ProjectService.js';
import { CoInstructorService } from './service/co-instructor.service.js';
import { InMemoryProjectRepository, SequenceJoinCodes } from './testing/fakes.js';

let users: InMemoryUserRepository;
let tokens: JwtTokenService;
let projects: InMemoryProjectRepository;
let service: ProjectService;
let app: express.Express;
let instructor: { id: string; cookie: string };
let now: Date;

function signedIn(role: Role) {
  const account = users.seed(`${randomUUID()}@uni.edu`, 'secret-pass', role);
  account.id = randomUUID();
  return { id: account.id, cookie: `${SESSION_COOKIE}=${tokens.issue(account.id).token}` };
}

beforeEach(() => {
  users = new InMemoryUserRepository();
  tokens = new JwtTokenService('test-secret-that-is-at-least-32-characters', 8);
  projects = new InMemoryProjectRepository();
  now = new Date('2027-01-20T03:00:00Z');
  const hasher = new FakeHasher();
  const userService = new UserService(users, hasher);
  service = new ProjectService(
    projects,
    new SequenceJoinCodes(
      Array.from({ length: 20 }, (_, i) => `CODE${String(i).padStart(4, '0')}`),
    ),
    new CoInstructorService(projects, projects, userService),
    () => now,
  );
  app = createApp({
    health: new HealthService({ databaseUp: async () => true }),
    auth: new AuthService(users, hasher, tokens),
    users: userService,
    projects: service,
  });
  instructor = signedIn('INSTRUCTOR');
});

const valid = {
  name: 'IT4490 Group project',
  term: '20261',
  courseCode: 'IT4490',
  classCode: '157240',
  startDate: '2026-09-07',
  endDate: '2026-12-20',
};
const create = (body: object) =>
  request(app).post('/api/v1/projects').set('Cookie', instructor.cookie).send(body);
const patch = (id: string, body: object) =>
  request(app).patch(`/api/v1/projects/${id}`).set('Cookie', instructor.cookie).send(body);
const seedProject = (endDate: string, extra: object = {}) =>
  service.createProject(instructor.id, {
    ...valid,
    startDate: new Date('2026-09-07'),
    endDate: new Date(endDate),
    ...extra,
  });

describe('Term, Course Code and Class Code (#130, FR04)', () => {
  it('stores the three fields and returns closesAt = end date + 30 days (BR-33)', async () => {
    const res = await create(valid);

    expect(res.status).toBe(201);
    expect(res.body.project).toMatchObject({
      term: '20261',
      courseCode: 'IT4490',
      classCode: '157240',
      status: 'ACTIVE',
      endDate: '2026-12-20',
      closesAt: '2027-01-19',
    });
  });

  it('upper-cases the Course Code', async () => {
    const res = await create({ ...valid, courseCode: ' it4490 ' });
    expect(res.body.project.courseCode).toBe('IT4490');
  });

  it.each([
    ['term with term number 4', { term: '20264' }],
    ['term with term number 0', { term: '20260' }],
    ['term without the term number', { term: '2026' }],
    ['term with letters', { term: '2026a' }],
    ['course code of one character', { courseCode: 'I' }],
    ['course code of 21 characters', { courseCode: 'A'.repeat(21) }],
    ['course code with a dash', { courseCode: 'IT-4490' }],
    ['empty class code', { classCode: '' }],
    ['class code of 21 characters', { classCode: '1'.repeat(21) }],
    ['class code with a space', { classCode: '157 240' }],
  ])('rejects a %s', async (_case, overrides) => {
    const res = await create({ ...valid, ...overrides });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(projects.rows).toHaveLength(0);
  });

  it.each(['term', 'courseCode', 'classCode'])('requires %s', async (field) => {
    const body: Record<string, unknown> = { ...valid };
    delete body[field];
    expect((await create(body)).status).toBe(400);
  });

  it('accepts the boundary values', async () => {
    for (const overrides of [
      { term: '20253' },
      { courseCode: 'AB' },
      { courseCode: 'A'.repeat(20) },
      { classCode: '1' },
      { classCode: 'aB3'.padEnd(20, '0') },
    ]) {
      expect((await create({ ...valid, ...overrides })).status).toBe(201);
    }
  });

  it('edits the three fields and the end date with PATCH', async () => {
    const project = await seedProject('2026-12-20');
    const res = await patch(project.id, {
      term: '20262',
      courseCode: 'it4491',
      classCode: '157999',
      endDate: '2027-01-10',
    });

    expect(res.status).toBe(200);
    expect(res.body.project).toMatchObject({
      term: '20262',
      courseCode: 'IT4491',
      classCode: '157999',
      endDate: '2027-01-10',
      closesAt: '2027-02-09',
    });
  });

  it('rejects an invalid Term or an end date before the start date in PATCH', async () => {
    const project = await seedProject('2026-12-20');
    expect((await patch(project.id, { term: '20264' })).status).toBe(400);
    const early = await patch(project.id, { endDate: '2026-09-01' });
    expect(early.status).toBe(400);
    expect(early.body.error.code).toBe('VALIDATION_ERROR');
    expect(projects.get(project.id).endDate).toEqual(new Date('2026-12-20'));
  });
});

describe('GET /projects order (FR46)', () => {
  it('lists active Projects first, then closed ones, each by Term descending', async () => {
    const old = await seedProject('2026-12-20', { name: 'Old active', term: '20252' });
    const recent = await seedProject('2026-12-20', { name: 'New active', term: '20261' });
    const archived = await seedProject('2026-12-20', { name: 'Old closed', term: '20251' });
    const closed = await seedProject('2026-12-20', { name: 'New closed', term: '20253' });
    await projects.closeProject(archived.id);
    await projects.closeProject(closed.id);

    const res = await request(app).get('/api/v1/projects').set('Cookie', instructor.cookie);

    expect(res.body.projects.map((p: { name: string }) => p.name)).toEqual([
      'New active',
      'Old active',
      'New closed',
      'Old closed',
    ]);
    expect(res.body.projects[0].id).toBe(recent.id);
    expect(res.body.projects[1].id).toBe(old.id);
  });

  it('breaks a Term tie by start date, newest first', () => {
    const p = (name: string, startDate: string): ProjectDetail =>
      ({ name, term: '20261', status: 'ACTIVE', startDate: new Date(startDate) }) as ProjectDetail;
    expect(sortForList([p('A', '2026-09-01'), p('B', '2026-10-01')]).map((x) => x.name)).toEqual([
      'B',
      'A',
    ]);
  });
});

describe('automatic closing (BR-33)', () => {
  // now = 2027-01-20 in Vietnam, so the cutoff is 2026-12-21: end dates before it are past the 30 days.
  it('closes an ACTIVE Project whose end date is more than 30 days ago and locks its grouping', async () => {
    const due = await seedProject('2026-12-20');

    expect(await service.closeExpiredProjects()).toBe(1);

    expect(projects.get(due.id)).toMatchObject({ status: 'CLOSED', groupingLocked: true });
  });

  it('does not close a Project before the 30 days have passed', async () => {
    const lastDay = await seedProject('2026-12-21');
    const recent = await seedProject('2027-01-15');

    expect(await service.closeExpiredProjects()).toBe(0);

    expect(projects.get(lastDay.id).status).toBe('ACTIVE');
    expect(projects.get(recent.id).status).toBe('ACTIVE');
  });

  it('is idempotent: a second run changes nothing', async () => {
    const due = await seedProject('2026-12-20');
    const manual = await seedProject('2027-01-15');
    await service.closeProject(instructor.id, manual.id);

    expect(await service.closeExpiredProjects()).toBe(1);
    const afterFirst = structuredClone(projects.rows);
    expect(await service.closeExpiredProjects()).toBe(0);

    expect(projects.rows).toEqual(afterFirst);
    expect(projects.get(due.id).status).toBe('CLOSED');
    expect(projects.get(manual.id).status).toBe('CLOSED');
  });

  it('counts the day in Vietnam, not in UTC', () => {
    // 17:30 UTC on 20 Jan is already 00:30 on 21 Jan in Vietnam.
    expect(autoCloseCutoff(new Date('2027-01-20T17:30:00Z'))).toEqual(new Date('2026-12-22'));
    expect(autoCloseCutoff(new Date('2027-01-20T16:30:00Z'))).toEqual(new Date('2026-12-21'));
  });
});

describe('a closed Project is read-only (BR-27, BR-33)', () => {
  it('answers 409 PROJECT_CLOSED to every PATCH after the automatic close, end date included', async () => {
    const project = await seedProject('2026-12-20');
    await service.closeExpiredProjects();

    for (const body of [
      { endDate: '2027-03-01' },
      { term: '20262' },
      { courseCode: 'IT4491' },
      { classCode: '1' },
      { flagThresholdK: 0.4 },
    ]) {
      const res = await patch(project.id, body);
      expect(res.status).toBe(409);
      expect(res.body.error.details.reason).toBe('PROJECT_CLOSED');
    }
    expect(projects.get(project.id).endDate).toEqual(new Date('2026-12-20'));
  });

  it('refuses a Student joining a closed Project with 409', async () => {
    const project = await seedProject('2026-12-20');
    await service.closeExpiredProjects();
    const student = signedIn('STUDENT');

    const res = await request(app)
      .post('/api/v1/projects/join')
      .set('Cookie', student.cookie)
      .send({ joinCode: project.joinCode, acceptDataNotice: true });

    expect(res.status).toBe(409);
    expect(res.body.error.details.reason).toBe('PROJECT_CLOSED');
  });
});
