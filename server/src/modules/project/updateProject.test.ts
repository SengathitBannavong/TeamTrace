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
import { ProjectService } from './service/ProjectService.js';
import { CoInstructorService } from './service/co-instructor.service.js';
import { InMemoryProjectRepository, SequenceJoinCodes } from './testing/fakes.js';

const DEFAULT_WEIGHTS = { I1: 25, I2: 15, I3: 15, I4: 15, I5: 10, I6: 20 };
const NEW_WEIGHTS = { I1: 30, I2: 10, I3: 20, I4: 10, I5: 10, I6: 20 };

let users: InMemoryUserRepository;
let tokens: JwtTokenService;
let projects: InMemoryProjectRepository;
let service: ProjectService;
let app: express.Express;
let owner: { id: string; cookie: string };
let projectId: string;

function signedIn(role: Role) {
  const account = users.seed(`${randomUUID()}@uni.edu`, 'secret-pass', role);
  account.id = randomUUID();
  return { id: account.id, cookie: `${SESSION_COOKIE}=${tokens.issue(account.id).token}` };
}

beforeEach(async () => {
  users = new InMemoryUserRepository();
  tokens = new JwtTokenService('test-secret-that-is-at-least-32-characters', 8);
  projects = new InMemoryProjectRepository();
  const hasher = new FakeHasher();
  const userService = new UserService(users, hasher);
  service = new ProjectService(
    projects,
    new SequenceJoinCodes(['AAAA1111']),
    new CoInstructorService(projects, projects, userService),
  );
  app = createApp({
    health: new HealthService({ databaseUp: async () => true }),
    auth: new AuthService(users, hasher, tokens),
    users: userService,
    projects: service,
  });
  owner = signedIn('INSTRUCTOR');
  const project = await service.createProject(owner.id, {
    name: 'IT4490 Group project',
    term: '20261',
    courseCode: 'IT4490',
    classCode: '157240',
    startDate: new Date('2026-09-07'),
    endDate: new Date('2026-12-20'),
  });
  projectId = project.id;
});

const update = (cookie: string, body: object, id = projectId) =>
  request(app).patch(`/api/v1/projects/${id}`).set('Cookie', cookie).send(body);

describe('PATCH /api/v1/projects/:projectId (US-07)', () => {
  it('saves the six weights and the threshold k', async () => {
    const res = await update(owner.cookie, { weights: NEW_WEIGHTS, flagThresholdK: 0.4 });

    expect(res.status).toBe(200);
    expect(res.body.project).toMatchObject({ weights: NEW_WEIGHTS, flagThresholdK: 0.4 });
  });

  it('changes only k when the weights are left out', async () => {
    const res = await update(owner.cookie, { flagThresholdK: 0.3 });

    expect(res.status).toBe(200);
    expect(res.body.project).toMatchObject({ weights: DEFAULT_WEIGHTS, flagThresholdK: 0.3 });
  });

  it('the next analysis reads the new values', async () => {
    await update(owner.cookie, { weights: NEW_WEIGHTS, flagThresholdK: 0.4 });

    expect(await service.getConfig(projectId)).toMatchObject({
      weights: NEW_WEIGHTS,
      flagThresholdK: 0.4,
    });
  });

  it.each([
    ['weights summing to 90', { weights: { ...NEW_WEIGHTS, I1: 20 } }],
    ['weights summing to 110', { weights: { ...NEW_WEIGHTS, I1: 40 } }],
    ['a missing weight', { weights: { I1: 30, I2: 10, I3: 20, I4: 20, I5: 20 } }],
    ['a fractional weight', { weights: { ...NEW_WEIGHTS, I1: 29.5, I2: 10.5 } }],
    ['k outside 0.1–0.9', { flagThresholdK: 0.05 }],
    ['an empty body', {}],
  ])('rejects %s and saves nothing', async (_case, body) => {
    const res = await update(owner.cookie, body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(await service.getConfig(projectId)).toMatchObject({
      weights: DEFAULT_WEIGHTS,
      flagThresholdK: 0.5,
    });
  });

  it('hides the Project from an Instructor who does not teach it', async () => {
    const res = await update(signedIn('INSTRUCTOR').cookie, { flagThresholdK: 0.3 });

    expect(res.status).toBe(404);
    expect((await service.getConfig(projectId)).flagThresholdK).toBe(0.5);
  });

  it('refuses a Student', async () => {
    const res = await update(signedIn('STUDENT').cookie, { flagThresholdK: 0.3 });

    expect(res.status).toBe(403);
  });

  it('returns 404 for an unknown Project', async () => {
    const res = await update(owner.cookie, { flagThresholdK: 0.3 }, randomUUID());

    expect(res.status).toBe(404);
  });

  it('keeps a closed Project read-only (BR-27)', async () => {
    projects.get(projectId).status = 'CLOSED';

    const res = await update(owner.cookie, { flagThresholdK: 0.3 });

    expect(res.status).toBe(409);
    expect(res.body.error.details.reason).toBe('PROJECT_CLOSED');
    expect((await service.getConfig(projectId)).flagThresholdK).toBe(0.5);
  });
});
