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
let projectId: string;

function signedIn(role: Role) {
  const account = users.seed(`${randomUUID()}@uni.edu`, 'secret-pass', role);
  account.id = randomUUID();
  return { id: account.id, cookie: `${SESSION_COOKIE}=${tokens.issue(account.id).token}` };
}

const list = (cookie: string, id = projectId) =>
  request(app).get(`/api/v1/projects/${id}/groups`).set('Cookie', cookie);

let instructor: ReturnType<typeof signedIn>;
let leader: ReturnType<typeof signedIn>;
let member: ReturnType<typeof signedIn>;
let left: ReturnType<typeof signedIn>;
let outsider: ReturnType<typeof signedIn>;
let groupId: string;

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
  instructor = signedIn('INSTRUCTOR');
  leader = signedIn('STUDENT');
  member = signedIn('STUDENT');
  left = signedIn('STUDENT');
  outsider = signedIn('STUDENT');
  projectId = randomUUID();
  groups.addProject(projectId, [leader.id, member.id, left.id], { instructorIds: [instructor.id] });
  groupId = 'g-alpha';
  groups.groups.push({ id: groupId, projectId, name: 'Alpha' });
  groups.groups.push({ id: 'g-0', projectId, name: 'Zulu' });
  groups.groups.push({ id: 'g-other', projectId: randomUUID(), name: 'Other' });
  groups.members.push(
    { groupId, userId: member.id, isLeader: false, active: true, name: 'Ann' },
    { groupId, userId: leader.id, isLeader: true, active: true, name: 'Zed' },
    { groupId, userId: left.id, isLeader: false, active: false, name: 'Gone' },
  );
});

describe('GET /api/v1/projects/:projectId/groups (UC06)', () => {
  it('shows a Project member the Groups, leader first, LEFT members excluded', async () => {
    const res = await list(member.cookie);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      groups: [
        {
          id: groupId,
          name: 'Alpha',
          topic: null,
          description: null,
          documentUrl: null,
          leaderId: leader.id,
          members: [
            { userId: leader.id, name: 'Zed', isLeader: true },
            { userId: member.id, name: 'Ann', isLeader: false },
          ],
        },
        {
          id: 'g-0',
          name: 'Zulu',
          topic: null,
          description: null,
          documentUrl: null,
          leaderId: '',
          members: [],
        },
      ],
    });
  });

  it('shows an Instructor of the Project the Groups', async () => {
    const res = await list(instructor.cookie);

    expect(res.status).toBe(200);
    expect(res.body.groups.map((g: { name: string }) => g.name)).toEqual(['Alpha', 'Zulu']);
    // UC23: the Student who left is free to be added to a Group; Students never get this list.
    expect(res.body.ungrouped).toEqual([{ userId: left.id, name: left.id }]);
    // The Instructor opens a Student's report with this id; the Student above gets none.
    expect(res.body.groups[0].members[0].memberId).toBeTruthy();
  });

  it('gives a Student only their own pending join request (UC24)', async () => {
    groups.pendingRequests.push({ id: 'r-1', groupId, userId: left.id });
    const requestIds = async (cookie: string) =>
      (await list(cookie)).body.groups.map((g: { myRequestId?: string }) => g.myRequestId);

    expect(await requestIds(left.cookie)).toEqual(['r-1', undefined]);
    expect(await requestIds(leader.cookie)).toEqual([undefined, undefined]);
    expect(await requestIds(instructor.cookie)).toEqual([undefined, undefined]);
  });

  it('answers 404 to someone outside the Project', async () => {
    expect((await list(outsider.cookie)).status).toBe(404);
    expect((await list(member.cookie, randomUUID())).status).toBe(404);
  });

  it('answers 401 without a session', async () => {
    expect((await request(app).get(`/api/v1/projects/${projectId}/groups`)).status).toBe(401);
  });
});
