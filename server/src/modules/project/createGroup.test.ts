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
import { GroupService } from './service/GroupService.js';
import { InMemoryGroupRepository } from './testing/groupFakes.js';

let users: InMemoryUserRepository;
let tokens: JwtTokenService;
let groups: InMemoryGroupRepository;
let app: express.Express;
let student: { id: string; cookie: string };
let projectId: string;

function signedIn(role: Role) {
  const account = users.seed(`${randomUUID()}@uni.edu`, 'secret-pass', role);
  account.id = randomUUID();
  return { id: account.id, cookie: `${SESSION_COOKIE}=${tokens.issue(account.id).token}` };
}

beforeEach(() => {
  users = new InMemoryUserRepository();
  tokens = new JwtTokenService('test-secret-that-is-at-least-32-characters', 8);
  groups = new InMemoryGroupRepository();
  const hasher = new FakeHasher();
  app = createApp({
    health: new HealthService({ databaseUp: async () => true }),
    auth: new AuthService(users, hasher, tokens),
    users: new UserService(users, hasher),
    groupManagement: new GroupService(groups),
  });
  student = signedIn('STUDENT');
  projectId = randomUUID();
  groups.addProject(projectId, [student.id]);
});

const createGroup = (cookie: string, name: string, id = projectId) =>
  request(app).post(`/api/v1/projects/${id}/groups`).set('Cookie', cookie).send({ name });

describe('POST /api/v1/projects/:projectId/groups (US-10)', () => {
  it('creates the Group with its creator as Group Leader', async () => {
    const res = await createGroup(student.cookie, '  Team Alpha ');

    expect(res.status).toBe(201);
    expect(res.body.group).toMatchObject({ projectId, name: 'Team Alpha', leaderId: student.id });
    expect(groups.members).toEqual([
      { groupId: res.body.group.id, userId: student.id, isLeader: true, active: true },
    ]);
  });

  it('refuses a Student who is already in a Group of the Project (BR-01)', async () => {
    await createGroup(student.cookie, 'Team Alpha');

    const res = await createGroup(student.cookie, 'Team Beta');

    expect(res.status).toBe(409);
    expect(res.body.error.details.reason).toBe('ALREADY_IN_GROUP');
    expect(groups.groups).toHaveLength(1);
  });

  it('lets the same Student lead a Group in another Project', async () => {
    const other = randomUUID();
    groups.addProject(other, [student.id]);
    await createGroup(student.cookie, 'Team Alpha');

    const res = await createGroup(student.cookie, 'Team Alpha', other);

    expect(res.status).toBe(201);
  });

  it('refuses when grouping is locked (BR-04)', async () => {
    groups.projects[0].groupingLocked = true;

    const res = await createGroup(student.cookie, 'Team Alpha');

    expect(res.status).toBe(409);
    expect(res.body.error.details.reason).toBe('GROUPING_LOCKED');
    expect(groups.groups).toHaveLength(0);
  });

  it('refuses in a closed Project (BR-27)', async () => {
    groups.projects[0].status = 'CLOSED';

    const res = await createGroup(student.cookie, 'Team Alpha');

    expect(res.status).toBe(409);
    expect(res.body.error.details.reason).toBe('PROJECT_CLOSED');
  });

  it('refuses a name another Group of the Project already uses', async () => {
    const classmate = signedIn('STUDENT');
    groups.projects[0].memberIds.push(classmate.id);
    await createGroup(classmate.cookie, 'Team Alpha');

    const res = await createGroup(student.cookie, 'Team Alpha');

    expect(res.status).toBe(409);
    expect(res.body.error.details.reason).toBe('GROUP_NAME_TAKEN');
  });

  it('hides a Project the Student has not joined', async () => {
    const res = await createGroup(signedIn('STUDENT').cookie, 'Team Alpha');

    expect(res.status).toBe(404);
    expect(groups.groups).toHaveLength(0);
  });

  it('only lets a Student create a Group', async () => {
    const res = await createGroup(signedIn('INSTRUCTOR').cookie, 'Team Alpha');

    expect(res.status).toBe(403);
  });

  it('rejects an empty name', async () => {
    const res = await createGroup(student.cookie, '   ');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
