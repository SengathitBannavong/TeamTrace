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
import { RandomJoinCodeGenerator } from './service/JoinCodeGenerator.js';
import { ProjectService } from './service/ProjectService.js';
import { CoInstructorService } from './service/co-instructor.service.js';
import { InMemoryProjectRepository, SequenceJoinCodes } from './testing/fakes.js';

let users: InMemoryUserRepository;
let tokens: JwtTokenService;
let projects: InMemoryProjectRepository;
let joinCodes: SequenceJoinCodes;
let app: express.Express;

const createProjectService = (joinCodeGenerator: SequenceJoinCodes) =>
  new ProjectService(
    projects,
    joinCodeGenerator,
    new CoInstructorService(projects, projects, new UserService(users, new FakeHasher())),
  );

beforeEach(() => {
  users = new InMemoryUserRepository();
  tokens = new JwtTokenService('test-secret-that-is-at-least-32-characters', 8);
  projects = new InMemoryProjectRepository();
  joinCodes = new SequenceJoinCodes(['AAAA1111', 'BBBB2222', 'CCCC3333']);
  const hasher = new FakeHasher();
  const userService = new UserService(users, hasher);
  app = createApp({
    health: new HealthService({ databaseUp: async () => true }),
    auth: new AuthService(users, hasher, tokens),
    users: userService,
    projects: new ProjectService(
      projects,
      joinCodes,
      new CoInstructorService(projects, projects, userService),
    ),
  });
});

function signedIn(role: Role) {
  const account = users.seed(`${randomUUID()}@uni.edu`, 'secret-pass', role);
  account.id = randomUUID();
  return { id: account.id, cookie: `${SESSION_COOKIE}=${tokens.issue(account.id).token}` };
}

const valid = {
  name: 'IT4490 Group project',
  term: '20261',
  courseCode: 'IT4490',
  classCode: '157240',
  startDate: '2026-09-07',
  endDate: '2026-12-20',
};

const create = (cookie: string, body: object) =>
  request(app).post('/api/v1/projects').set('Cookie', cookie).send(body);

describe('POST /api/v1/projects (US-06)', () => {
  it('creates the Project with the creator as Instructor and a Join Code', async () => {
    const instructor = signedIn('INSTRUCTOR');

    const res = await create(instructor.cookie, valid);

    expect(res.status).toBe(201);
    expect(res.body.project).toMatchObject({
      name: valid.name,
      startDate: '2026-09-07',
      endDate: '2026-12-20',
      joinCode: 'AAAA1111',
      status: 'ACTIVE',
    });
    expect(projects.rows[0].instructorIds).toEqual([instructor.id]);
  });

  it('gives every Project a different Join Code, retrying when one is taken', async () => {
    const instructor = signedIn('INSTRUCTOR');
    const repeating = new SequenceJoinCodes(['AAAA1111', 'AAAA1111', 'BBBB2222']);
    const service = createProjectService(repeating);
    const input = { ...valid, startDate: new Date('2026-09-07'), endDate: new Date('2026-12-20') };

    const first = await service.createProject(instructor.id, input);
    const second = await service.createProject(instructor.id, input);

    expect(first.joinCode).toBe('AAAA1111');
    expect(second.joinCode).toBe('BBBB2222');
  });

  it('generates Join Codes of 8 upper-case letters or digits', () => {
    const generator = new RandomJoinCodeGenerator();
    for (let i = 0; i < 50; i++) expect(generator.next()).toMatch(/^[A-Z0-9]{8}$/);
  });

  it('uses the default weights 25/15/15/15/10/20 and k = 0.5 when none are given (BR-20)', async () => {
    const res = await create(signedIn('INSTRUCTOR').cookie, valid);

    expect(res.body.project.weights).toEqual({ I1: 25, I2: 15, I3: 15, I4: 15, I5: 10, I6: 20 });
    expect(res.body.project).toMatchObject({
      flagThresholdK: 0.5,
      warmUpWeeks: 2,
      minGroupSize: 3,
      maxGroupSize: 5,
    });
  });

  it('keeps the weights, threshold and Group sizes the Instructor sets', async () => {
    const weights = { I1: 30, I2: 10, I3: 20, I4: 10, I5: 10, I6: 20 };
    const res = await create(signedIn('INSTRUCTOR').cookie, {
      ...valid,
      weights,
      flagThresholdK: 0.4,
      minGroupSize: 2,
      maxGroupSize: 6,
    });

    expect(res.status).toBe(201);
    expect(res.body.project).toMatchObject({ weights, flagThresholdK: 0.4, minGroupSize: 2 });
  });

  it('accepts Project name, Group size, threshold, and warm-up boundary values', async () => {
    const cookie = signedIn('INSTRUCTOR').cookie;
    const shortestName = await create(cookie, { ...valid, name: 'abc' });
    const longestName = await create(cookie, {
      ...valid,
      name: 'x'.repeat(100),
      minGroupSize: 1,
      maxGroupSize: 10,
      flagThresholdK: 0.1,
      warmUpWeeks: 0,
    });
    const upperThresholdAndWarmUp = await create(cookie, {
      ...valid,
      name: 'Another valid Project',
      flagThresholdK: 0.9,
      warmUpWeeks: 6,
    });

    expect(shortestName.status).toBe(201);
    expect(longestName.status).toBe(201);
    expect(longestName.body.project).toMatchObject({
      name: 'x'.repeat(100),
      minGroupSize: 1,
      maxGroupSize: 10,
      flagThresholdK: 0.1,
      warmUpWeeks: 0,
    });
    expect(upperThresholdAndWarmUp.status).toBe(201);
    expect(upperThresholdAndWarmUp.body.project).toMatchObject({
      flagThresholdK: 0.9,
      warmUpWeeks: 6,
    });
  });

  it.each([
    ['end date before start date', { endDate: '2026-09-01' }, 'endDate'],
    ['end date equal to start date', { endDate: '2026-09-07' }, 'endDate'],
    ['name longer than 100 characters', { name: 'x'.repeat(101) }, 'name'],
    ['min Group size above max', { minGroupSize: 6, maxGroupSize: 4 }, 'minGroupSize'],
    ['min above the default max', { minGroupSize: 6 }, 'minGroupSize'],
    ['Group size below 1', { minGroupSize: 0 }, 'minGroupSize'],
    [
      'weights not summing to 100',
      { weights: { I1: 25, I2: 15, I3: 15, I4: 15, I5: 10, I6: 10 } },
      'weights',
    ],
    ['k outside 0.1–0.9', { flagThresholdK: 0.95 }, 'flagThresholdK'],
    ['warm-up period below 0 weeks', { warmUpWeeks: -1 }, 'warmUpWeeks'],
    ['warm-up period above 6 weeks', { warmUpWeeks: 7 }, 'warmUpWeeks'],
    ['name shorter than 3 characters', { name: 'ab' }, 'name'],
    ['Group size above 10', { maxGroupSize: 11 }, 'maxGroupSize'],
  ])('rejects %s and creates nothing', async (_case, change, field) => {
    const res = await create(signedIn('INSTRUCTOR').cookie, { ...valid, ...change });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.fields.map((f: { path: string[] }) => f.path[0])).toContain(
      field,
    );
    expect(projects.rows).toHaveLength(0);
  });

  it('only lets an Instructor create a Project', async () => {
    const res = await create(signedIn('STUDENT').cookie, valid);

    expect(res.status).toBe(403);
    expect(projects.rows).toHaveLength(0);
  });

  it('needs a session', async () => {
    const res = await request(app).post('/api/v1/projects').send(valid);

    expect(res.status).toBe(401);
  });
});
