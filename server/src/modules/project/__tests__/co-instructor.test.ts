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
let owner: { id: string; cookie: string };
let projectId: string;

function signedIn(role: Role) {
  const account = users.seed(`${randomUUID()}@uni.edu`, 'secret-pass', role);
  account.id = randomUUID();
  return { id: account.id, cookie: `${SESSION_COOKIE}=${tokens.issue(account.id).token}` };
}

function emailFor(userId: string): string {
  const user = users.rows.find((row) => row.id === userId);
  if (!user) throw new Error(`no user ${userId}`);
  return user.email;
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

const add = (cookie: string, email: string) =>
  request(app)
    .post(`/api/v1/projects/${projectId}/instructors`)
    .set('Cookie', cookie)
    .send({ email });

const remove = (cookie: string, userId: string) =>
  request(app).delete(`/api/v1/projects/${projectId}/instructors/${userId}`).set('Cookie', cookie);

describe('Co-Instructor management (US-08, #38)', () => {
  it('lets the assigned Instructor add an Instructor account by email', async () => {
    const target = signedIn('INSTRUCTOR');
    const email = emailFor(target.id);

    const response = await add(owner.cookie, email);

    expect(response.status).toBe(201);
    expect(response.body.instructor).toMatchObject({ id: target.id, email });
    expect(projects.get(projectId).instructorIds).toContain(target.id);
  });

  it('lists the Instructors to an Instructor of the Project, not to a Student member', async () => {
    const target = signedIn('INSTRUCTOR');
    await add(owner.cookie, emailFor(target.id));
    const student = signedIn('STUDENT');
    await projects.addMember(projectId, student.id);
    const read = (cookie: string) =>
      request(app).get(`/api/v1/projects/${projectId}`).set('Cookie', cookie);

    const seen = await read(owner.cookie);
    const asStudent = await read(student.cookie);

    expect(seen.body.project.instructors.map((i: { id: string }) => i.id)).toEqual([
      owner.id,
      target.id,
    ]);
    expect(asStudent.status).toBe(200);
    expect(asStudent.body.project).not.toHaveProperty('instructors');
  });

  it('rejects a missing account or a non-Instructor account', async () => {
    const missing = await add(owner.cookie, 'missing@uni.edu');
    const student = signedIn('STUDENT');
    const wrongRole = await add(owner.cookie, emailFor(student.id));

    expect(missing.status).toBe(404);
    expect(wrongRole.status).toBe(400);
    expect(wrongRole.body.error.code).toBe('VALIDATION_ERROR');
    expect(projects.get(projectId).instructorIds).toEqual([owner.id]);
  });

  it('rejects duplicate assignments and non-owner Instructors', async () => {
    const target = signedIn('INSTRUCTOR');
    const email = emailFor(target.id);
    await add(owner.cookie, email);

    const duplicate = await add(owner.cookie, email);
    const otherInstructor = signedIn('INSTRUCTOR');
    const unauthorized = await add(otherInstructor.cookie, email);

    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.details.reason).toBe('ALREADY_PROJECT_INSTRUCTOR');
    expect(unauthorized.status).toBe(404);
  });

  it('requires an active Project and an Instructor session', async () => {
    const student = signedIn('STUDENT');
    const target = signedIn('INSTRUCTOR');
    const forbidden = await add(student.cookie, emailFor(target.id));

    projects.get(projectId).status = 'CLOSED';
    const closed = await add(owner.cookie, emailFor(target.id));

    expect(forbidden.status).toBe(403);
    expect(closed.status).toBe(409);
    expect(closed.body.error.details.reason).toBe('PROJECT_CLOSED');
  });

  it('never removes the last Instructor', async () => {
    const response = await remove(owner.cookie, owner.id);

    expect(response.status).toBe(409);
    expect(response.body.error.details.reason).toBe('LAST_INSTRUCTOR');
    expect(projects.get(projectId).instructorIds).toEqual([owner.id]);
  });

  it('gives a Co-Instructor Project access until the assignment is removed', async () => {
    const coInstructor = signedIn('INSTRUCTOR');
    await add(owner.cookie, emailFor(coInstructor.id));

    const listed = await request(app).get('/api/v1/projects').set('Cookie', coInstructor.cookie);
    const viewed = await request(app)
      .get(`/api/v1/projects/${projectId}`)
      .set('Cookie', coInstructor.cookie);
    const updated = await request(app)
      .patch(`/api/v1/projects/${projectId}`)
      .set('Cookie', coInstructor.cookie)
      .send({ flagThresholdK: 0.4 });

    expect(listed.body.projects).toHaveLength(1);
    expect(viewed.status).toBe(200);
    expect(updated.status).toBe(200);

    expect((await remove(owner.cookie, coInstructor.id)).status).toBe(204);
    const listedAfterRemoval = await request(app)
      .get('/api/v1/projects')
      .set('Cookie', coInstructor.cookie);
    const viewedAfterRemoval = await request(app)
      .get(`/api/v1/projects/${projectId}`)
      .set('Cookie', coInstructor.cookie);
    const updatedAfterRemoval = await request(app)
      .patch(`/api/v1/projects/${projectId}`)
      .set('Cookie', coInstructor.cookie)
      .send({ flagThresholdK: 0.3 });

    expect(listedAfterRemoval.body.projects).toHaveLength(0);
    expect(viewedAfterRemoval.status).toBe(404);
    expect(updatedAfterRemoval.status).toBe(404);
  });

  it('returns not found when removing an Instructor who is not assigned', async () => {
    const target = signedIn('INSTRUCTOR');

    const response = await remove(owner.cookie, target.id);

    expect(response.status).toBe(404);
  });
});
