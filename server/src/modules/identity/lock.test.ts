import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import { HealthService } from '../health/service/HealthService.js';
import type { Role, UserAccount } from './domain/User.js';
import { AuthService } from './service/AuthService.js';
import { JwtTokenService } from './service/TokenService.js';
import { UserService } from './service/UserService.js';
import { FakeHasher, InMemoryUserRepository } from './testing/fakes.js';

let repo: InMemoryUserRepository;
let app: ReturnType<typeof createApp>;
let admin: UserAccount;
let adminCookie: string;

const passwordOf = (account: UserAccount) => `${account.email.split('@')[0]}-pass`;

function seed(email: string, role: Role = 'STUDENT'): UserAccount {
  const row = repo.seed(email, `${email.split('@')[0]}-pass`, role);
  row.id = randomUUID();
  return row;
}

const login = (account: UserAccount) =>
  request(app)
    .post('/api/v1/auth/login')
    .send({ email: account.email, password: passwordOf(account) });

async function signIn(account: UserAccount): Promise<string> {
  const res = await login(account);
  expect(res.status).toBe(200);
  return (res.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
}

const setLocked = (cookie: string, userId: string, body: unknown) =>
  request(app)
    .patch(`/api/v1/admin/users/${userId}/lock`)
    .set('Cookie', cookie)
    .send(body as object);

beforeEach(async () => {
  repo = new InMemoryUserRepository();
  const hasher = new FakeHasher();
  app = createApp({
    health: new HealthService({ databaseUp: async () => true }),
    auth: new AuthService(
      repo,
      hasher,
      new JwtTokenService('test-secret-that-is-at-least-32-characters', 8),
    ),
    users: new UserService(repo, hasher),
  });
  admin = seed('admin@x.vn', 'ADMIN');
  adminCookie = await signIn(admin);
});

describe('PATCH /api/v1/admin/users/:userId/lock (UC03, FR03)', () => {
  it('locks an account and returns the user with its locked state', async () => {
    const student = seed('student@x.vn');

    const res = await setLocked(adminCookie, student.id, { locked: true });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      user: {
        id: student.id,
        name: 'student',
        email: 'student@x.vn',
        role: 'STUDENT',
        locked: true,
      },
    });
    expect(student.locked).toBe(true);
  });

  it('stops a locked user from signing in, with a clear ACCOUNT_LOCKED error and no cookie', async () => {
    const student = seed('student@x.vn');
    await setLocked(adminCookie, student.id, { locked: true });

    const res = await login(student);

    expect(res.status).toBe(403);
    expect(res.body.error).toEqual({
      code: 'ACCOUNT_LOCKED',
      message: 'This account is locked. Contact an administrator.',
      details: {},
    });
    expect(res.headers['set-cookie']).toBeUndefined();
  });

  it('ends sessions the user opened before the lock', async () => {
    const student = seed('student@x.vn');
    const cookie = await signIn(student);

    await setLocked(adminCookie, student.id, { locked: true });

    const res = await request(app).get('/api/v1/auth/me').set('Cookie', cookie);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('lets the user sign in normally again after unlocking', async () => {
    const student = seed('student@x.vn');
    await setLocked(adminCookie, student.id, { locked: true });

    const res = await setLocked(adminCookie, student.id, { locked: false });

    expect(res.status).toBe(200);
    expect(res.body.user.locked).toBe(false);
    const again = await login(student);
    expect(again.status).toBe(200);
    expect(again.body.user.email).toBe('student@x.vn');
  });

  it('can lock Instructor and other Admin accounts', async () => {
    const teacher = seed('teacher@x.vn', 'INSTRUCTOR');
    const other = seed('admin2@x.vn', 'ADMIN');

    expect((await setLocked(adminCookie, teacher.id, { locked: true })).status).toBe(200);
    expect((await setLocked(adminCookie, other.id, { locked: true })).status).toBe(200);
    expect((await login(other)).status).toBe(403);
  });

  it('refuses to let an Admin lock their own account', async () => {
    const res = await setLocked(adminCookie, admin.id, { locked: true });

    expect(res.status).toBe(403);
    expect(res.body.error).toMatchObject({
      code: 'FORBIDDEN',
      message: 'You cannot lock or unlock your own account',
    });
    expect(admin.locked).toBe(false);
    expect((await login(admin)).status).toBe(200);
  });

  it.each([{}, { locked: 'yes' }, { locked: 1 }, { locked: null }])(
    'rejects body %j with 400',
    async (body) => {
      const student = seed('student@x.vn');

      expect((await setLocked(adminCookie, student.id, body)).status).toBe(400);
      expect(student.locked).toBe(false);
    },
  );

  it('returns 400 for a malformed user id', async () => {
    expect((await setLocked(adminCookie, 'not-a-uuid', { locked: true })).status).toBe(400);
  });

  it('returns 404 for an unknown user', async () => {
    const res = await setLocked(adminCookie, randomUUID(), { locked: true });

    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });

  it('returns 401 without a session', async () => {
    const student = seed('student@x.vn');

    const res = await request(app)
      .patch(`/api/v1/admin/users/${student.id}/lock`)
      .send({ locked: true });

    expect(res.status).toBe(401);
    expect(student.locked).toBe(false);
  });

  it.each<Role>(['STUDENT', 'INSTRUCTOR'])('returns 403 for a %s caller', async (role) => {
    const caller = seed('caller@x.vn', role);
    const target = seed('target@x.vn');

    const res = await setLocked(await signIn(caller), target.id, { locked: true });

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
    expect(target.locked).toBe(false);
  });
});
