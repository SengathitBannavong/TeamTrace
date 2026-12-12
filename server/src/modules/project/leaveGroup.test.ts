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
let instructor: { id: string; cookie: string };
let projectId: string;
let sourceGroupId: string;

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
  instructor = signedIn('INSTRUCTOR');
  projectId = randomUUID();
  sourceGroupId = randomUUID();
  groups.addProject(projectId, [student.id], { instructorIds: [instructor.id] });
  groups.groups.push({ id: sourceGroupId, projectId, name: 'Team Alpha' });
  groups.members.push({
    groupId: sourceGroupId,
    userId: student.id,
    isLeader: false,
    active: true,
    status: 'ACTIVE',
    joinedAt: new Date('2026-09-07T00:00:00Z'),
  });
});

const leave = (cookie: string, groupId = sourceGroupId) =>
  request(app).post(`/api/v1/groups/${groupId}/leave`).set('Cookie', cookie);

describe('POST /api/v1/groups/:groupId/leave (US-14, Issue #44)', () => {
  it('lets an active regular member leave before grouping is locked', async () => {
    const res = await leave(student.cookie);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ groupId: sourceGroupId, userId: student.id });
    const membership = groups.members.find(
      (member) => member.groupId === sourceGroupId && member.userId === student.id,
    );
    expect(membership).toMatchObject({
      active: false,
      status: 'LEFT',
    });
    expect(membership?.leftAt).toBeInstanceOf(Date);
  });

  it('lets the Student join another Group immediately after leaving', async () => {
    await leave(student.cookie);

    const createTarget = await request(app)
      .post(`/api/v1/projects/${projectId}/groups`)
      .set('Cookie', student.cookie)
      .send({ name: 'Team Beta' });

    expect(createTarget.status).toBe(201);
    expect(createTarget.body.group.leaderId).toBe(student.id);
    expect(
      groups.members.filter((member) => member.userId === student.id && member.active),
    ).toHaveLength(1);
  });

  it('rejects leave after grouping is locked', async () => {
    groups.projects[0].groupingLocked = true;

    const res = await leave(student.cookie);

    expect(res.status).toBe(409);
    expect(res.body.error.details.reason).toBe('GROUPING_LOCKED');
  });

  it('rejects a closed Project', async () => {
    groups.projects[0].status = 'CLOSED';

    const res = await leave(student.cookie);

    expect(res.status).toBe(409);
    expect(res.body.error.details.reason).toBe('PROJECT_CLOSED');
  });

  it('rejects non-members and Students outside the target Project', async () => {
    const outsider = signedIn('STUDENT');
    const notMember = await leave(outsider.cookie);

    const otherProjectId = randomUUID();
    const otherGroupId = randomUUID();
    groups.addProject(otherProjectId, [outsider.id], { instructorIds: [instructor.id] });
    groups.groups.push({ id: otherGroupId, projectId: otherProjectId, name: 'Other Team' });
    const wrongProject = await leave(student.cookie, otherGroupId);

    expect(notMember.status).toBe(404);
    expect(wrongProject.status).toBe(404);
  });

  it('rejects Instructor accounts and unauthenticated requests', async () => {
    const forbidden = await leave(instructor.cookie);
    const unauthenticated = await request(app).post(`/api/v1/groups/${sourceGroupId}/leave`);

    expect(forbidden.status).toBe(403);
    expect(unauthenticated.status).toBe(401);
  });

  it('rejects invalid Group IDs', async () => {
    const res = await leave(student.cookie, 'not-a-uuid');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('blocks a Group Leader until leadership is transferred', async () => {
    const leader = groups.members.find(
      (member) => member.groupId === sourceGroupId && member.userId === student.id,
    )!;
    leader.isLeader = true;

    const res = await leave(student.cookie);

    expect(res.status).toBe(409);
    expect(res.body.error.details.reason).toBe('LEADER_TRANSFER_REQUIRED');
    expect(leader.active).toBe(true);

    const member = signedIn('STUDENT');
    groups.projects[0].memberIds.push(member.id);
    groups.members.push({
      groupId: sourceGroupId,
      userId: member.id,
      isLeader: false,
      active: true,
      status: 'ACTIVE',
      joinedAt: new Date(),
    });

    const transfer = await request(app)
      .put(`/api/v1/groups/${sourceGroupId}/leader`)
      .set('Cookie', student.cookie)
      .send({ newLeaderId: member.id });
    expect(transfer.status).toBe(200);

    const leaveAfterTransfer = await leave(student.cookie);
    expect(leaveAfterTransfer.status).toBe(200);
  });
});
