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

  it('accepts Group names at the 1 and 100 character boundaries', async () => {
    const classmate = signedIn('STUDENT');
    groups.projects[0].memberIds.push(classmate.id);

    const shortest = await createGroup(student.cookie, 'A');
    const longest = await createGroup(classmate.cookie, 'G'.repeat(100));

    expect(shortest.status).toBe(201);
    expect(longest.status).toBe(201);
    expect(longest.body.group.name).toBe('G'.repeat(100));
  });

  it('rejects a Group name longer than 100 characters', async () => {
    const res = await createGroup(student.cookie, 'G'.repeat(101));

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(groups.groups).toHaveLength(0);
  });
});

describe('PUT /api/v1/groups/:groupId/leader (US-12)', () => {
  const setupGroup = (leaderId: string, memberId: string) => {
    const groupId = randomUUID();
    groups.groups.push({ id: groupId, projectId, name: 'Team Alpha' });
    groups.members.push(
      { groupId, userId: leaderId, isLeader: true, active: true },
      { groupId, userId: memberId, isLeader: false, active: true },
    );
    return groupId;
  };

  const transferLeader = (cookie: string, groupId: string, newLeaderId: string) =>
    request(app)
      .put(`/api/v1/groups/${groupId}/leader`)
      .set('Cookie', cookie)
      .send({ newLeaderId });

  it('transfers leadership between active members', async () => {
    const newLeaderId = randomUUID();
    const groupId = setupGroup(student.id, newLeaderId);

    const res = await transferLeader(student.cookie, groupId, newLeaderId);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ groupId, leaderId: newLeaderId });
    expect(
      groups.members.filter((member) => member.groupId === groupId && member.isLeader),
    ).toHaveLength(1);
    expect(groups.members.find((member) => member.userId === student.id)?.isLeader).toBe(false);
    expect(groups.members.find((member) => member.userId === newLeaderId)?.isLeader).toBe(true);
  });

  it('forbids a non-leader member', async () => {
    const newLeaderId = randomUUID();
    const member = signedIn('STUDENT');
    const groupId = setupGroup(student.id, member.id);

    const res = await transferLeader(member.cookie, groupId, newLeaderId);

    expect(res.status).toBe(403);
    expect(groups.members.find((entry) => entry.userId === student.id)?.isLeader).toBe(true);
  });

  it('forbids an Instructor', async () => {
    const newLeaderId = randomUUID();
    const instructor = signedIn('INSTRUCTOR');
    const groupId = setupGroup(student.id, newLeaderId);

    const res = await transferLeader(instructor.cookie, groupId, newLeaderId);

    expect(res.status).toBe(403);
  });

  it('forbids a Group Leader from another Group', async () => {
    const currentLeader = signedIn('STUDENT');
    const newLeaderId = randomUUID();
    const groupId = setupGroup(student.id, newLeaderId);
    setupGroup(currentLeader.id, randomUUID());

    const res = await transferLeader(currentLeader.cookie, groupId, newLeaderId);

    expect(res.status).toBe(403);
  });

  it('rejects invalid group and new leader UUIDs before calling the service', async () => {
    const invalidGroup = await transferLeader(student.cookie, 'not-a-uuid', randomUUID());
    const invalidLeader = await transferLeader(student.cookie, randomUUID(), 'not-a-uuid');

    expect(invalidGroup.status).toBe(400);
    expect(invalidGroup.body.error.code).toBe('VALIDATION_ERROR');
    expect(invalidLeader.status).toBe(400);
    expect(invalidLeader.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects a target who is not an active member', async () => {
    const groupId = setupGroup(student.id, randomUUID());

    const res = await transferLeader(student.cookie, groupId, randomUUID());

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(
      groups.members.filter((member) => member.groupId === groupId && member.isLeader),
    ).toHaveLength(1);
  });

  it('rejects transferring leadership to the current Group Leader', async () => {
    const groupId = setupGroup(student.id, randomUUID());

    const res = await transferLeader(student.cookie, groupId, student.id);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
    expect(
      groups.members.filter((member) => member.groupId === groupId && member.isLeader),
    ).toHaveLength(1);
  });
});
