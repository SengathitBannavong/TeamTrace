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
import { ProjectService } from './service/ProjectService.js';
import { CoInstructorService } from './service/co-instructor.service.js';
import { InMemoryProjectRepository, SequenceJoinCodes } from './testing/fakes.js';

let users: InMemoryUserRepository;
let tokens: JwtTokenService;
let groups: InMemoryGroupRepository;
let app: express.Express;
let instructor: { id: string; cookie: string };
let coInstructor: { id: string; cookie: string };
let student: { id: string; cookie: string };
let projectId: string;
let sourceGroupId: string;
let targetGroupId: string;

function signedIn(role: Role) {
  const account = users.seed(`${randomUUID()}@uni.edu`, 'secret-pass', role);
  account.id = randomUUID();
  return { id: account.id, cookie: `${SESSION_COOKIE}=${tokens.issue(account.id).token}` };
}

beforeEach(async () => {
  users = new InMemoryUserRepository();
  tokens = new JwtTokenService('test-secret-that-is-at-least-32-characters', 8);
  groups = new InMemoryGroupRepository();
  const hasher = new FakeHasher();
  const userService = new UserService(users, hasher);
  const projectRepository = new InMemoryProjectRepository();
  const projectService = new ProjectService(
    projectRepository,
    new SequenceJoinCodes(['AAAA1111']),
    new CoInstructorService(projectRepository, projectRepository, userService),
  );
  app = createApp({
    health: new HealthService({ databaseUp: async () => true }),
    auth: new AuthService(users, hasher, tokens),
    users: userService,
    groupManagement: new GroupService(groups),
    projects: projectService,
  });

  instructor = signedIn('INSTRUCTOR');
  coInstructor = signedIn('INSTRUCTOR');
  student = signedIn('STUDENT');
  const project = await projectService.createProject(instructor.id, {
    name: 'US-13 Group project',
    term: '20261',
    courseCode: 'IT4490',
    classCode: '157240',
    startDate: new Date('2026-09-07'),
    endDate: new Date('2026-12-20'),
  });
  projectId = project.id;
  sourceGroupId = randomUUID();
  targetGroupId = randomUUID();

  groups.addProject(projectId, [student.id], {
    instructorIds: [instructor.id, coInstructor.id],
  });
  groups.groups.push(
    { id: sourceGroupId, projectId, name: 'Team Alpha' },
    { id: targetGroupId, projectId, name: 'Team Beta' },
  );
  groups.members.push({
    groupId: sourceGroupId,
    userId: student.id,
    isLeader: false,
    active: true,
  });
});

const setLock = (cookie: string, locked: boolean, id = projectId) =>
  request(app).put(`/api/v1/projects/${id}/grouping-lock`).set('Cookie', cookie).send({ locked });

const assign = (cookie: string, userId: string, targetGroupId: string, id = projectId) =>
  request(app)
    .put(`/api/v1/projects/${id}/students/${userId}/group`)
    .set('Cookie', cookie)
    .send({ targetGroupId });

describe('US-13 grouping lock (Issue #43)', () => {
  it('lets the assigned Instructor lock and unlock grouping', async () => {
    const locked = await setLock(instructor.cookie, true);
    expect(locked.status).toBe(200);
    expect(locked.body).toEqual({ groupingLocked: true });
    expect(groups.projects[0].groupingLocked).toBe(true);

    const unlocked = await setLock(coInstructor.cookie, false);
    expect(unlocked.status).toBe(200);
    expect(unlocked.body).toEqual({ groupingLocked: false });
  });

  it('rejects non-Instructors and Instructors outside the Project', async () => {
    const studentResponse = await setLock(student.cookie, true);
    const outsider = signedIn('INSTRUCTOR');
    const outsiderResponse = await setLock(outsider.cookie, true);

    expect(studentResponse.status).toBe(403);
    expect(outsiderResponse.status).toBe(403);
    expect(groups.projects[0].groupingLocked).toBe(false);
  });

  it('rejects closed Projects and validates the lock body', async () => {
    groups.projects[0].status = 'CLOSED';
    const closed = await setLock(instructor.cookie, true);
    const invalid = await setLock(instructor.cookie, 'yes' as unknown as boolean);

    expect(closed.status).toBe(409);
    expect(closed.body.error.details.reason).toBe('PROJECT_CLOSED');
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('blocks Student leave while locked and blocks Group Leader leave', async () => {
    groups.projects[0].groupingLocked = true;
    const leaveLocked = await request(app)
      .post(`/api/v1/groups/${sourceGroupId}/leave`)
      .set('Cookie', student.cookie);

    expect(leaveLocked.status).toBe(409);
    expect(leaveLocked.body.error.details.reason).toBe('GROUPING_LOCKED');

    const leader = signedIn('STUDENT');
    const leaderGroupId = randomUUID();
    groups.projects[0].memberIds.push(leader.id);
    groups.groups.push({ id: leaderGroupId, projectId, name: 'Team Gamma' });
    groups.members.push({
      groupId: leaderGroupId,
      userId: leader.id,
      isLeader: true,
      active: true,
    });
    groups.projects[0].groupingLocked = false;
    const leaderLeave = await request(app)
      .post(`/api/v1/groups/${leaderGroupId}/leave`)
      .set('Cookie', leader.cookie);

    expect(leaderLeave.status).toBe(409);
    expect(leaderLeave.body.error.details.reason).toBe('LEADER_TRANSFER_REQUIRED');
  });
});

describe('US-13 Student assignment (Issue #43)', () => {
  it('moves a Student atomically and can bypass target capacity while locked', async () => {
    groups.projects[0].groupingLocked = true;

    const res = await assign(instructor.cookie, student.id, targetGroupId);

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      projectId,
      userId: student.id,
      targetGroupId,
    });
    expect(
      groups.members.find((m) => m.groupId === sourceGroupId && m.userId === student.id)?.active,
    ).toBe(false);
    expect(
      groups.members.find((m) => m.groupId === targetGroupId && m.userId === student.id)?.active,
    ).toBe(true);
  });

  it('rejects Student, outsider Instructor, and invalid IDs', async () => {
    const studentResponse = await assign(student.cookie, student.id, targetGroupId);
    const outsider = signedIn('INSTRUCTOR');
    const outsiderResponse = await assign(outsider.cookie, student.id, targetGroupId);
    const invalidProject = await assign(instructor.cookie, student.id, targetGroupId, 'bad');
    const invalidTarget = await assign(instructor.cookie, student.id, 'bad');
    const invalidStudent = await assign(instructor.cookie, 'bad', targetGroupId);

    expect(studentResponse.status).toBe(403);
    expect(outsiderResponse.status).toBe(403);
    expect(invalidProject.status).toBe(400);
    expect(invalidTarget.status).toBe(400);
    expect(invalidStudent.status).toBe(400);
  });

  it('rejects cross-project, same-Group, and unknown target or Student', async () => {
    const otherProjectId = randomUUID();
    const otherGroupId = randomUUID();
    groups.addProject(otherProjectId, []);
    groups.groups.push({ id: otherGroupId, projectId: otherProjectId, name: 'Other' });

    const cross = await assign(instructor.cookie, student.id, otherGroupId);
    const same = await assign(instructor.cookie, student.id, sourceGroupId);
    const unknownStudent = await assign(instructor.cookie, randomUUID(), targetGroupId);
    const unknownGroup = await assign(instructor.cookie, student.id, randomUUID());

    expect(cross.status).toBe(409);
    expect(cross.body.error.details.reason).toBe('CROSS_PROJECT');
    expect(same.status).toBe(409);
    expect(same.body.error.details.reason).toBe('SAME_GROUP');
    expect(unknownStudent.status).toBe(404);
    expect(unknownGroup.status).toBe(404);
  });

  it('blocks moving the outgoing Group Leader until leadership is reassigned', async () => {
    const leaderMember = groups.members.find(
      (m) => m.groupId === sourceGroupId && m.userId === student.id,
    )!;
    leaderMember.isLeader = true;

    const res = await assign(instructor.cookie, student.id, targetGroupId);

    expect(res.status).toBe(409);
    expect(res.body.error.details.reason).toBe('LEADER_TRANSFER_REQUIRED');
    expect(leaderMember.active).toBe(true);
  });

  it('adds a Project member without an existing Group and records the new membership', async () => {
    const ungrouped = signedIn('STUDENT');
    groups.projects[0].memberIds.push(ungrouped.id);

    const res = await assign(instructor.cookie, ungrouped.id, targetGroupId);

    expect(res.status).toBe(200);
    expect(
      groups.members.find((m) => m.groupId === targetGroupId && m.userId === ungrouped.id)?.active,
    ).toBe(true);
  });
});
