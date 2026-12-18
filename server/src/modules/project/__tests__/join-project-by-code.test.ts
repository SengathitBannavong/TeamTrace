import { randomUUID } from 'node:crypto';
import type express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../../app.js';
import { SESSION_COOKIE } from '../../../common/http/AuthMiddleware.js';
import { HealthService } from '../../health/service/HealthService.js';
import { AuthService, type Role } from '../../identity/service/AuthService.js';
import { JwtTokenService } from '../../identity/service/TokenService.js';
import { UserService } from '../../identity/service/UserService.js';
import { FakeHasher, InMemoryUserRepository } from '../../identity/testing/fakes.js';
import { ProjectService } from '../service/ProjectService.js';
import { CoInstructorService } from '../service/co-instructor.service.js';
import { InMemoryProjectRepository, SequenceJoinCodes } from '../testing/fakes.js';

let users: InMemoryUserRepository;
let projects: InMemoryProjectRepository;
let tokens: JwtTokenService;
let service: ProjectService;
let app: express.Express;
let projectId: string;

function signedIn(role: Role) {
  const account = users.seed(`${randomUUID()}@uni.edu`, 'secret-pass', role);
  account.id = randomUUID();
  return { id: account.id, cookie: `${SESSION_COOKIE}=${tokens.issue(account.id).token}` };
}

beforeEach(async () => {
  users = new InMemoryUserRepository();
  projects = new InMemoryProjectRepository();
  tokens = new JwtTokenService('test-secret-that-is-at-least-32-characters', 8);
  const hasher = new FakeHasher();
  const userService = new UserService(users, hasher);
  const coInstructorService = new CoInstructorService(projects, projects, userService);
  service = new ProjectService(projects, new SequenceJoinCodes(['AAAA1111']), coInstructorService);
  app = createApp({
    health: new HealthService({ databaseUp: async () => true }),
    auth: new AuthService(users, hasher, tokens),
    users: userService,
    projects: service,
  });
  const instructor = signedIn('INSTRUCTOR');
  const project = await service.createProject(instructor.id, {
    name: 'IT4490 Group project',
    term: '20261',
    courseCode: 'IT4490',
    classCode: '157240',
    startDate: new Date('2026-09-07'),
    endDate: new Date('2026-12-20'),
  });
  projectId = project.id;
});

const join = (cookie: string, joinCode: string) =>
  request(app)
    .post('/api/v1/projects/join')
    .set('Cookie', cookie)
    .send({ joinCode, acceptDataNotice: true });

describe('POST /api/v1/projects/join (US-09, #39)', () => {
  it('joins an active Project after normalizing the Join Code and lists it for the Student', async () => {
    const student = signedIn('STUDENT');

    const response = await join(student.cookie, '  aaaa1111 \n');
    const listed = await request(app).get('/api/v1/projects').set('Cookie', student.cookie);

    expect(response.status).toBe(200);
    expect(response.body.project).toMatchObject({ id: projectId, joinCode: 'AAAA1111' });
    expect(listed.body.projects).toHaveLength(1);
    expect(listed.body.projects[0].id).toBe(projectId);
  });

  it('rejects empty and unknown Join Codes', async () => {
    const student = signedIn('STUDENT');

    const empty = await join(student.cookie, '   ');
    expect(empty.status).toBe(400);
    expect(empty.body.error.code).toBe('VALIDATION_ERROR');

    const missing = await join(student.cookie, 'MISSING1');

    expect(missing.status).toBe(404);
    expect(missing.body.error.code).toBe('NOT_FOUND');
  });

  it('rejects a closed Project', async () => {
    projects.get(projectId).status = 'CLOSED';

    const response = await join(signedIn('STUDENT').cookie, 'AAAA1111');

    expect(response.status).toBe(409);
    expect(response.body.error.code).toBe('CONFLICT');
    expect(response.body.error.details.reason).toBe('PROJECT_CLOSED');
  });

  it('rejects a Student who is already a Project member', async () => {
    const student = signedIn('STUDENT');
    await join(student.cookie, 'AAAA1111');

    const duplicate = await join(student.cookie, 'AAAA1111');

    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('CONFLICT');
    expect(duplicate.body.error.details.reason).toBe('ALREADY_MEMBER');
  });

  it('forbids an Instructor from joining via the Student endpoint', async () => {
    const instructor = signedIn('INSTRUCTOR');

    const response = await join(instructor.cookie, 'AAAA1111');

    expect(response.status).toBe(403);
    expect(response.body.error.code).toBe('FORBIDDEN');
  });

  it('requires the data notice to be accepted on the server (FR40)', async () => {
    const student = signedIn('STUDENT');

    const response = await request(app)
      .post('/api/v1/projects/join')
      .set('Cookie', student.cookie)
      .send({ joinCode: 'AAAA1111' });

    expect(response.status).toBe(400);
    expect(response.body.error.code).toBe('VALIDATION_ERROR');
    expect(projects.get(projectId).memberIds).not.toContain(student.id);
  });
});
