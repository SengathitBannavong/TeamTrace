import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import { EventBus } from '../../common/event/EventBus.js';
import { HealthService } from '../health/service/HealthService.js';
import { AuthService } from '../identity/service/AuthService.js';
import { registerNotificationListeners } from '../identity/service/NotificationListener.js';
import type { INotificationService } from '../identity/service/NotificationService.js';
import { JwtTokenService } from '../identity/service/TokenService.js';
import { UserService } from '../identity/service/UserService.js';
import { FakeHasher, InMemoryUserRepository } from '../identity/testing/fakes.js';
import { TaskService } from './service/TaskService.js';
import { InMemoryProjectTeamService, InMemoryTaskRepository } from './testing/fakes.js';

const SECRET = 'test-secret-that-is-at-least-32-characters';
const PROJECT_ID = '11111111-1111-4111-8111-111111111111';
const GROUP_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_GROUP_ID = '33333333-3333-4333-8333-333333333333';
const LEADER_MEMBER_ID = '44444444-4444-4444-8444-444444444441';
const MEMBER_ID = '44444444-4444-4444-8444-444444444442';
const LEFT_MEMBER_ID = '44444444-4444-4444-8444-444444444443';
const OUTSIDER_MEMBER_ID = '44444444-4444-4444-8444-444444444444';

type SentNotification = { userId: string; type: string; content: string; link?: string };

class FakeNotificationService implements INotificationService {
  readonly sent: SentNotification[] = [];
  failNext = false;

  async notify(
    userId: string,
    type: 'TASK_ASSIGNED',
    content: string,
    link?: string,
  ): Promise<void> {
    if (this.failNext) {
      throw new Error('Notification delivery failed');
    }
    this.sent.push({ userId, type, content, link });
  }

  async listUnread() {
    return [];
  }

  async markRead() {}
}

let users: InMemoryUserRepository;
let projectTeam: InMemoryProjectTeamService;
let taskRepo: InMemoryTaskRepository;
let notifications: FakeNotificationService;
let events: EventBus;
let app: ReturnType<typeof createApp>;

let leaderCookie: string;
let memberCookie: string;
let outsiderCookie: string;
let instructorCookie: string;
let leaderUserId: string;
let memberUserId: string;

async function signIn(email: string, password: string): Promise<string> {
  const res = await request(app).post('/api/v1/auth/login').send({ email, password });
  expect(res.status).toBe(200);
  const cookies = res.headers['set-cookie'] as unknown as string[];
  return cookies[0].split(';')[0];
}

beforeEach(async () => {
  users = new InMemoryUserRepository();
  const hasher = new FakeHasher();
  const tokens = new JwtTokenService(SECRET, 8);
  const auth = new AuthService(users, hasher, tokens);

  const leaderAccount = users.seed('leader@student.edu.vn', 'pass1234', 'STUDENT');
  const memberAccount = users.seed('member@student.edu.vn', 'pass1234', 'STUDENT');
  const leftAccount = users.seed('left@student.edu.vn', 'pass1234', 'STUDENT');
  const outsiderAccount = users.seed('outsider@student.edu.vn', 'pass1234', 'STUDENT');
  const instructorAccount = users.seed('instructor@uni.edu.vn', 'pass1234', 'INSTRUCTOR');

  leaderUserId = leaderAccount.id;
  memberUserId = memberAccount.id;

  projectTeam = new InMemoryProjectTeamService();
  projectTeam.seedProject({
    id: PROJECT_ID,
    name: 'IT4490 Project 01',
    startDate: new Date('2026-12-01T00:00:00.000Z'),
    endDate: new Date('2026-12-31T00:00:00.000Z'),
    status: 'ACTIVE',
  });
  projectTeam.seedGroup({ id: GROUP_ID, projectId: PROJECT_ID, name: 'Group 01' });
  projectTeam.seedGroup({ id: OTHER_GROUP_ID, projectId: PROJECT_ID, name: 'Group 02' });
  projectTeam.seedInstructor(PROJECT_ID, instructorAccount.id);

  projectTeam.seedMember({
    id: LEADER_MEMBER_ID,
    groupId: GROUP_ID,
    userId: leaderAccount.id,
    name: leaderAccount.name,
    email: leaderAccount.email,
    isLeader: true,
    status: 'ACTIVE',
    joinedAt: new Date('2026-12-01T00:00:00.000Z'),
  });
  projectTeam.seedMember({
    id: MEMBER_ID,
    groupId: GROUP_ID,
    userId: memberAccount.id,
    name: memberAccount.name,
    email: memberAccount.email,
    isLeader: false,
    status: 'ACTIVE',
    joinedAt: new Date('2026-12-01T00:00:00.000Z'),
  });
  projectTeam.seedMember({
    id: LEFT_MEMBER_ID,
    groupId: GROUP_ID,
    userId: leftAccount.id,
    name: leftAccount.name,
    email: leftAccount.email,
    isLeader: false,
    status: 'LEFT',
    joinedAt: new Date('2026-12-01T00:00:00.000Z'),
  });
  projectTeam.seedMember({
    id: OUTSIDER_MEMBER_ID,
    groupId: OTHER_GROUP_ID,
    userId: outsiderAccount.id,
    name: outsiderAccount.name,
    email: outsiderAccount.email,
    isLeader: true,
    status: 'ACTIVE',
    joinedAt: new Date('2026-12-01T00:00:00.000Z'),
  });

  const memberNames = new Map<string, string>([
    [LEADER_MEMBER_ID, leaderAccount.name],
    [MEMBER_ID, memberAccount.name],
    [LEFT_MEMBER_ID, leftAccount.name],
    [OUTSIDER_MEMBER_ID, outsiderAccount.name],
  ]);

  taskRepo = new InMemoryTaskRepository(memberNames);
  notifications = new FakeNotificationService();
  events = new EventBus();
  registerNotificationListeners(events, notifications);

  const taskService = new TaskService(taskRepo, projectTeam, events);

  app = createApp({
    health: new HealthService({ databaseUp: async () => true }),
    auth,
    users: new UserService(users, hasher),
    groups: projectTeam,
    tasks: taskService,
  });

  leaderCookie = await signIn('leader@student.edu.vn', 'pass1234');
  memberCookie = await signIn('member@student.edu.vn', 'pass1234');
  outsiderCookie = await signIn('outsider@student.edu.vn', 'pass1234');
  instructorCookie = await signIn('instructor@uni.edu.vn', 'pass1234');
});

const validBody = {
  title: 'Implement login API',
  description: 'Add JWT cookie login endpoint',
  deadline: '2026-12-15T17:00:00.000Z',
  complexityPoints: 3,
  assigneeMemberId: MEMBER_ID,
};

function postCreateTask(cookie: string | null, body: unknown, groupId = GROUP_ID) {
  const req = request(app).post(`/api/v1/groups/${groupId}/tasks`);
  return (cookie ? req.set('Cookie', cookie) : req).send(body as object);
}

describe('POST /api/v1/groups/:groupId/tasks (UC09 / FR11)', () => {
  it('allows the Group Leader to create a Task with status TODO', async () => {
    const res = await postCreateTask(leaderCookie, validBody);

    expect(res.status).toBe(201);
    expect(res.body.task).toMatchObject({
      groupId: GROUP_ID,
      assigneeMemberId: MEMBER_ID,
      title: validBody.title,
      description: validBody.description,
      complexityPoints: 3,
      status: 'TODO',
      doneAt: null,
    });
    expect(taskRepo.tasks).toHaveLength(1);
  });

  it('creates an initial TaskStatusLog recording TODO and the Group Leader actor', async () => {
    const res = await postCreateTask(leaderCookie, validBody);

    expect(res.status).toBe(201);
    expect(taskRepo.statusLogs).toHaveLength(1);
    expect(taskRepo.statusLogs[0]).toMatchObject({
      taskId: res.body.task.id,
      fromStatus: 'NONE',
      toStatus: 'TODO',
      actorId: leaderUserId,
      reason: null,
    });
  });

  it('notifies the assignee once with task title, project/group name, role, and deadline', async () => {
    const res = await postCreateTask(leaderCookie, validBody);

    expect(res.status).toBe(201);
    expect(notifications.sent).toHaveLength(1);
    const notif = notifications.sent[0];
    expect(notif.userId).toBe(memberUserId);
    expect(notif.type).toBe('TASK_ASSIGNED');
    expect(notif.content).toContain(validBody.title);
    expect(notif.content).toContain('IT4490 Project 01');
    expect(notif.content).toContain('Group 01');
    expect(notif.content).toContain('2026-12-15');
    expect(notif.link).toBe(`/student/groups/${GROUP_ID}/tasks`);
  });

  it('does not silently swallow notification delivery failures', async () => {
    notifications.failNext = true;

    const res = await postCreateTask(leaderCookie, validBody);

    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL');
  });

  it('returns 401 for an unauthenticated user', async () => {
    const res = await postCreateTask(null, validBody);

    expect(res.status).toBe(401);
    expect(taskRepo.tasks).toHaveLength(0);
    expect(taskRepo.statusLogs).toHaveLength(0);
  });

  it('returns 403 when a regular group member attempts to create a Task', async () => {
    const res = await postCreateTask(memberCookie, validBody);

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(taskRepo.tasks).toHaveLength(0);
    expect(taskRepo.statusLogs).toHaveLength(0);
  });

  it('returns 403 when an outsider or instructor attempts to create a Task', async () => {
    const outsiderRes = await postCreateTask(outsiderCookie, validBody);
    const instructorRes = await postCreateTask(instructorCookie, validBody);

    expect(outsiderRes.status).toBe(403);
    expect(instructorRes.status).toBe(403);
    expect(taskRepo.tasks).toHaveLength(0);
  });

  it('rejects an assignee from another group', async () => {
    const res = await postCreateTask(leaderCookie, {
      ...validBody,
      assigneeMemberId: OUTSIDER_MEMBER_ID,
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(taskRepo.tasks).toHaveLength(0);
    expect(taskRepo.statusLogs).toHaveLength(0);
  });

  it('rejects an assignee who has LEFT the group', async () => {
    const res = await postCreateTask(leaderCookie, {
      ...validBody,
      assigneeMemberId: LEFT_MEMBER_ID,
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(taskRepo.tasks).toHaveLength(0);
  });

  it('rejects a deadline before the Project start date', async () => {
    const res = await postCreateTask(leaderCookie, {
      ...validBody,
      deadline: '2026-11-30T23:59:59.000Z',
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(taskRepo.tasks).toHaveLength(0);
    expect(taskRepo.statusLogs).toHaveLength(0);
  });

  it('rejects a deadline after the Project end date', async () => {
    const res = await postCreateTask(leaderCookie, {
      ...validBody,
      deadline: '2027-01-01T00:00:00.000Z',
    });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(taskRepo.tasks).toHaveLength(0);
    expect(taskRepo.statusLogs).toHaveLength(0);
  });

  it('accepts deadlines on the Project start and end boundary dates', async () => {
    const startRes = await postCreateTask(leaderCookie, {
      ...validBody,
      deadline: '2026-12-01T00:00:00.000Z',
    });
    const endRes = await postCreateTask(leaderCookie, {
      ...validBody,
      deadline: '2026-12-31T23:59:59.000Z',
    });

    expect(startRes.status).toBe(201);
    expect(endRes.status).toBe(201);
    expect(taskRepo.tasks).toHaveLength(2);
  });

  it.each([1, 2, 3, 5])('accepts valid Complexity Points value %i', async (points) => {
    const res = await postCreateTask(leaderCookie, {
      ...validBody,
      complexityPoints: points,
    });

    expect(res.status).toBe(201);
    expect(res.body.task.complexityPoints).toBe(points);
  });

  it.each([0, -1, 4, 6, 8, 2.5, '3', null])(
    'rejects invalid Complexity Points value %s without creating a Task',
    async (points) => {
      const res = await postCreateTask(leaderCookie, {
        ...validBody,
        complexityPoints: points,
      });

      expect(res.status).toBe(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(taskRepo.tasks).toHaveLength(0);
      expect(taskRepo.statusLogs).toHaveLength(0);
    },
  );

  it('rejects missing required fields without leaving partial data', async () => {
    const res = await postCreateTask(leaderCookie, { title: 'Only title' });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(taskRepo.tasks).toHaveLength(0);
    expect(taskRepo.statusLogs).toHaveLength(0);
  });

  it('returns 409 PROJECT_CLOSED when the Project is closed', async () => {
    projectTeam.seedProject({
      id: PROJECT_ID,
      name: 'IT4490 Project 01',
      startDate: new Date('2026-12-01T00:00:00.000Z'),
      endDate: new Date('2026-12-31T00:00:00.000Z'),
      status: 'CLOSED',
    });

    const res = await postCreateTask(leaderCookie, validBody);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
    expect(res.body.error.details.reason).toBe('PROJECT_CLOSED');
    expect(taskRepo.tasks).toHaveLength(0);
  });
});
