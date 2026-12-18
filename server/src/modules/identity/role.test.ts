import { randomUUID } from 'node:crypto';
import cookieParser from 'cookie-parser';
import express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import { authenticate, requireRole } from '../../common/http/AuthMiddleware.js';
import { errorHandler } from '../../common/http/errors.js';
import { HealthService } from '../health/service/HealthService.js';
import type { Role, UserAccount } from './domain/User.js';
import { AuthService } from './service/AuthService.js';
import { JwtTokenService } from './service/TokenService.js';
import { UserService } from './service/UserService.js';
import { FakeHasher, InMemoryUserRepository } from './testing/fakes.js';

let repo: InMemoryUserRepository;
let auth: AuthService;
let app: express.Express;
let admin: UserAccount;
let adminCookie: string;

// POST /projects is not built yet; this stands in for it with the guard spec/07-api.md gives it.
const projectsApp = () =>
  express()
    .use(cookieParser())
    .post('/projects', authenticate(auth), requireRole('INSTRUCTOR'), (_req, res) => {
      res.status(201).json({ ok: true });
    })
    .use(errorHandler);

function seed(email: string, role: Role): UserAccount {
  const row = repo.seed(email, `${role.toLowerCase()}-pass`, role);
  row.id = randomUUID();
  return row;
}

async function signIn(account: UserAccount): Promise<string> {
  const res = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: account.email, password: `${account.role.toLowerCase()}-pass` });
  expect(res.status).toBe(200);
  return (res.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
}

const setRole = (cookie: string, userId: string, body: unknown) =>
  request(app)
    .patch(`/api/v1/admin/users/${userId}/role`)
    .set('Cookie', cookie)
    .send(body as object);

const createProject = (cookie: string) =>
  request(projectsApp()).post('/projects').set('Cookie', cookie);

beforeEach(async () => {
  repo = new InMemoryUserRepository();
  const hasher = new FakeHasher();
  auth = new AuthService(
    repo,
    hasher,
    new JwtTokenService('test-secret-that-is-at-least-32-characters', 8),
  );
  app = createApp({
    health: new HealthService({ databaseUp: async () => true }),
    auth,
    users: new UserService(repo, hasher),
  });
  admin = seed('admin@x.vn', 'ADMIN');
  adminCookie = await signIn(admin);
});

describe('PATCH /api/v1/admin/users/:userId/role (UC03, FR03)', () => {
  it('grants the INSTRUCTOR role to a Student', async () => {
    const student = seed('student@x.vn', 'STUDENT');

    const res = await setRole(adminCookie, student.id, { role: 'INSTRUCTOR' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      user: { id: student.id, name: 'student', email: 'student@x.vn', role: 'INSTRUCTOR' },
    });
    expect(student.role).toBe('INSTRUCTOR');
  });

  it('lets the user create Projects at once, in the session opened before the grant', async () => {
    const student = seed('student@x.vn', 'STUDENT');
    const cookie = await signIn(student);
    expect((await createProject(cookie)).status).toBe(403);

    await setRole(adminCookie, student.id, { role: 'INSTRUCTOR' });

    expect((await createProject(cookie)).status).toBe(201);
  });

  it('revokes the INSTRUCTOR role', async () => {
    const teacher = seed('teacher@x.vn', 'INSTRUCTOR');

    const res = await setRole(adminCookie, teacher.id, { role: 'STUDENT' });

    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('STUDENT');
    expect(teacher.role).toBe('STUDENT');
  });

  it('stops the user creating Projects at once, in the session opened before the revocation', async () => {
    const teacher = seed('teacher@x.vn', 'INSTRUCTOR');
    const cookie = await signIn(teacher);
    expect((await createProject(cookie)).status).toBe(201);

    await setRole(adminCookie, teacher.id, { role: 'STUDENT' });

    const res = await createProject(cookie);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('is idempotent when the user already has the role', async () => {
    const teacher = seed('teacher@x.vn', 'INSTRUCTOR');

    const res = await setRole(adminCookie, teacher.id, { role: 'INSTRUCTOR' });

    expect(res.status).toBe(200);
    expect(teacher.role).toBe('INSTRUCTOR');
  });

  it('refuses to let an Admin change their own role', async () => {
    const res = await setRole(adminCookie, admin.id, { role: 'STUDENT' });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(admin.role).toBe('ADMIN');
  });

  it('refuses to change the role of another Admin account', async () => {
    const other = seed('admin2@x.vn', 'ADMIN');

    const res = await setRole(adminCookie, other.id, { role: 'STUDENT' });

    expect(res.status).toBe(409);
    expect(res.body.error.details.reason).toBe('ADMIN_ACCOUNT');
    expect(other.role).toBe('ADMIN');
  });

  it('cannot grant the ADMIN role', async () => {
    const student = seed('student@x.vn', 'STUDENT');

    const res = await setRole(adminCookie, student.id, { role: 'ADMIN' });

    expect(res.status).toBe(400);
    expect(student.role).toBe('STUDENT');
  });

  it.each([{}, { role: 'teacher' }, { role: null }])('rejects body %j with 400', async (body) => {
    const student = seed('student@x.vn', 'STUDENT');

    expect((await setRole(adminCookie, student.id, body)).status).toBe(400);
  });

  it('returns 400 for a malformed user id', async () => {
    expect((await setRole(adminCookie, 'not-a-uuid', { role: 'INSTRUCTOR' })).status).toBe(400);
  });

  it('returns 404 for an unknown user', async () => {
    const res = await setRole(adminCookie, randomUUID(), { role: 'INSTRUCTOR' });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('returns 401 without a session', async () => {
    const student = seed('student@x.vn', 'STUDENT');

    const res = await request(app)
      .patch(`/api/v1/admin/users/${student.id}/role`)
      .send({ role: 'INSTRUCTOR' });

    expect(res.status).toBe(401);
    expect(student.role).toBe('STUDENT');
  });

  it.each<Role>(['STUDENT', 'INSTRUCTOR'])('returns 403 for a %s caller', async (role) => {
    const caller = seed('caller@x.vn', role);
    const target = seed('target@x.vn', 'STUDENT');

    const res = await setRole(await signIn(caller), target.id, { role: 'INSTRUCTOR' });

    expect(res.status).toBe(403);
    expect(target.role).toBe('STUDENT');
  });
});

describe('GET /api/v1/admin/users (UC03)', () => {
  const listUsers = (cookie: string, query = '') =>
    request(app).get(`/api/v1/admin/users${query}`).set('Cookie', cookie);

  it('lists users by name without password hashes', async () => {
    seed('zoe@x.vn', 'STUDENT');
    const lena = seed('lena@x.vn', 'INSTRUCTOR');
    lena.locked = true;

    const res = await listUsers(adminCookie);

    expect(res.status).toBe(200);
    expect(res.body.users.map((u: { name: string }) => u.name)).toEqual(['admin', 'lena', 'zoe']);
    expect(res.body.users[1]).toEqual({
      id: lena.id,
      name: 'lena',
      email: 'lena@x.vn',
      role: 'INSTRUCTOR',
      locked: true,
    });
    expect(JSON.stringify(res.body)).not.toContain('hashed');
  });

  it('filters by name or email, case-insensitive and trimmed', async () => {
    seed('Mai@x.vn', 'STUDENT');
    seed('bob@mail.vn', 'STUDENT');

    const res = await listUsers(adminCookie, '?q=%20MAI%20');

    expect(res.body.users.map((u: { email: string }) => u.email)).toEqual([
      'bob@mail.vn',
      'Mai@x.vn',
    ]);
  });

  it('filters by role', async () => {
    seed('s@x.vn', 'STUDENT');
    seed('i@x.vn', 'INSTRUCTOR');

    const res = await listUsers(adminCookie, '?role=INSTRUCTOR');

    expect(res.body.users.map((u: { email: string }) => u.email)).toEqual(['i@x.vn']);
  });

  it('rejects an unknown role with 400', async () => {
    expect((await listUsers(adminCookie, '?role=BOSS')).status).toBe(400);
  });

  it('answers 403 to a non-Admin', async () => {
    const cookie = await signIn(seed('i@x.vn', 'INSTRUCTOR'));
    expect((await listUsers(cookie)).status).toBe(403);
  });
});
