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
import { CoInstructorService } from './service/co-instructor.service.js';
import { ProjectService } from './service/ProjectService.js';
import { InMemoryProjectRepository, SequenceJoinCodes } from './testing/fakes.js';

let users: InMemoryUserRepository;
let tokens: JwtTokenService;
let projects: InMemoryProjectRepository;
let service: ProjectService;
let app: express.Express;
let owner: { id: string; cookie: string };
let coInstructor: { id: string; cookie: string };
let outsider: { id: string; cookie: string };
let student: { id: string; cookie: string };
let projectId: string;
const projectName = 'IT4490 Group project';
const joinCode = 'AAAA1111';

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
    new SequenceJoinCodes([joinCode, joinCode, 'BBBB2222']),
    new CoInstructorService(projects, projects, userService),
  );
  app = createApp({
    health: new HealthService({ databaseUp: async () => true }),
    auth: new AuthService(users, hasher, tokens),
    users: userService,
    projects: service,
  });
  owner = signedIn('INSTRUCTOR');
  coInstructor = signedIn('INSTRUCTOR');
  outsider = signedIn('INSTRUCTOR');
  student = signedIn('STUDENT');
  const project = await service.createProject(owner.id, {
    name: projectName,
    term: '20261',
    courseCode: 'IT4490',
    classCode: '157240',
    startDate: new Date('2026-09-07'),
    endDate: new Date('2026-12-20'),
  });
  projectId = project.id;
  projects.relatedRecordIds.add('group');
  projects.relatedRecordIds.add('task');
  projects.relatedRecordIds.add('peer-review');
});

const closeProject = (cookie: string, id = projectId) =>
  request(app).post(`/api/v1/projects/${id}/close`).set('Cookie', cookie);

const deleteProject = (cookie: string, confirmationName: string, id = projectId) =>
  request(app).delete(`/api/v1/projects/${id}`).set('Cookie', cookie).send({ confirmationName });

describe('POST /api/v1/projects/:projectId/close (US-44, Issue #74)', () => {
  it('lets an assigned Instructor close a Project and invalidate its Join Code', async () => {
    await service.addInstructor(owner.id, projectId, userEmail(coInstructor.id));

    const close = await closeProject(coInstructor.cookie);
    expect(close.status).toBe(200);
    expect(close.body.project.status).toBe('CLOSED');
    expect(close.body.project.groupingLocked).toBe(true);

    const join = await request(app)
      .post('/api/v1/projects/join')
      .set('Cookie', student.cookie)
      .send({ joinCode, acceptDataNotice: true });
    expect(join.status).toBe(409);
    expect(join.body.error.details.reason).toBe('PROJECT_CLOSED');
  });

  it('rejects closing by an unauthorized Instructor', async () => {
    const res = await closeProject(outsider.cookie);
    expect(res.status).toBe(403);
  });

  it('rejects closing by a Student and an unauthenticated request', async () => {
    expect((await closeProject(student.cookie)).status).toBe(403);
    expect((await closeProject('', projectId)).status).toBe(401);
  });

  it('rejects unknown Projects and repeated close operations', async () => {
    expect((await closeProject(owner.cookie, randomUUID())).status).toBe(404);

    await closeProject(owner.cookie);
    const repeat = await closeProject(owner.cookie);
    expect(repeat.status).toBe(409);
    expect(repeat.body.error.details.reason).toBe('PROJECT_ALREADY_CLOSED');
  });

  it('rejects invalid Project UUID params', async () => {
    const res = await closeProject(owner.cookie, 'not-a-uuid');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('DELETE /api/v1/projects/:projectId (US-44, Issue #74)', () => {
  it('deletes a Project only when the exact name is confirmed', async () => {
    const mismatch = await deleteProject(owner.cookie, 'wrong name');
    expect(mismatch.status).toBe(400);
    expect(projects.rows).toHaveLength(1);

    const deleted = await deleteProject(owner.cookie, projectName);
    expect(deleted.status).toBe(204);
    expect(projects.rows).toHaveLength(0);
  });

  it('rejects empty and overlong confirmation names', async () => {
    const empty = await deleteProject(owner.cookie, '');
    const overlong = await deleteProject(owner.cookie, 'x'.repeat(201));
    expect(empty.status).toBe(400);
    expect(overlong.status).toBe(400);
    expect(projects.rows).toHaveLength(1);
  });

  it('rejects deletion by unauthorized Instructors and Students', async () => {
    expect((await deleteProject(outsider.cookie, projectName)).status).toBe(403);
    expect((await deleteProject(student.cookie, projectName)).status).toBe(403);
  });

  it('returns 404 for an unknown Project', async () => {
    const res = await deleteProject(owner.cookie, projectName, randomUUID());
    expect(res.status).toBe(404);
  });

  it('cascades and removes all associated Project data', async () => {
    expect(projects.relatedRecordIds.size).toBe(3);

    const res = await deleteProject(owner.cookie, projectName);
    expect(res.status).toBe(204);
    expect(projects.relatedRecordIds.size).toBe(0);
    expect(projects.rows).toHaveLength(0);
  });

  it('requires authentication', async () => {
    const res = await request(app)
      .delete(`/api/v1/projects/${projectId}`)
      .send({ confirmationName: projectName });
    expect(res.status).toBe(401);
  });
});

function userEmail(userId: string): string {
  const user = users.rows.find((row) => row.id === userId);
  if (!user) throw new Error('User not found');
  return user.email;
}

describe('POST /api/v1/projects/:projectId/join-code (UC04)', () => {
  const regenerate = (cookie: string) =>
    request(app).post(`/api/v1/projects/${projectId}/join-code`).set('Cookie', cookie);

  it('replaces the code, skipping a taken one, and the old code stops working', async () => {
    const res = await regenerate(owner.cookie);
    expect(res.status).toBe(200);
    expect(res.body.project.joinCode).toBe('BBBB2222');
    await expect(service.joinByCode(student.id, joinCode)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
  });

  it('is only for an Instructor of an open Project', async () => {
    expect((await regenerate(student.cookie)).status).toBe(403);
    expect((await regenerate(outsider.cookie)).status).toBe(404);
    projects.get(projectId).status = 'CLOSED';
    expect((await regenerate(owner.cookie)).body.error.details.reason).toBe('PROJECT_CLOSED');
  });
});
