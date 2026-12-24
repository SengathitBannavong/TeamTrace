import bcrypt from 'bcrypt';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import { HealthService } from '../health/service/HealthService.js';
import { AuthService } from './service/AuthService.js';
import { BcryptPasswordHasher, type IPasswordHasher } from './service/PasswordHasher.js';
import { JwtTokenService } from './service/TokenService.js';
import { UserService } from './service/UserService.js';
import { FakeHasher, InMemoryUserRepository } from './testing/fakes.js';

let repo: InMemoryUserRepository;
let app: ReturnType<typeof createApp>;

function build(hasher: IPasswordHasher) {
  const tokens = new JwtTokenService('test-secret-that-is-at-least-32-characters', 8);
  app = createApp({
    health: new HealthService({ databaseUp: async () => true }),
    auth: new AuthService(repo, hasher, tokens),
    users: new UserService(repo, hasher),
  });
}

beforeEach(() => {
  repo = new InMemoryUserRepository();
  build(new FakeHasher());
});

const login = (email: string, password: string) =>
  request(app).post('/api/v1/auth/login').send({ email, password });

async function signIn(email: string, password: string): Promise<string> {
  const res = await login(email, password);
  expect(res.status).toBe(200);
  return (res.headers['set-cookie'] as unknown as string[])[0].split(';')[0];
}

const patchMe = (cookie: string | null, body: unknown) => {
  const req = request(app).patch('/api/v1/me');
  return (cookie ? req.set('Cookie', cookie) : req).send(body as object);
};
const putPassword = (cookie: string | null, body: unknown) => {
  const req = request(app).put('/api/v1/me/password');
  return (cookie ? req.set('Cookie', cookie) : req).send(body as object);
};

describe('PATCH /api/v1/me (update display name)', () => {
  let cookie: string;
  beforeEach(async () => {
    repo.seed('student@x.vn', 'student-pass');
    cookie = await signIn('student@x.vn', 'student-pass');
  });

  it('returns 401 without a session', async () => {
    const res = await patchMe(null, { name: 'New Name' });

    expect(res.status).toBe(401);
    expect(repo.rows[0].name).toBe('student');
  });

  it('saves the new name and returns the updated user', async () => {
    const res = await patchMe(cookie, { name: 'Nguyễn Văn An' });

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      user: { id: 'user-1', name: 'Nguyễn Văn An', email: 'student@x.vn', role: 'STUDENT' },
    });
    expect(repo.rows[0].name).toBe('Nguyễn Văn An');
  });

  it('shows the new name in the session user (GET /auth/me)', async () => {
    await patchMe(cookie, { name: 'Renamed' });
    const me = await request(app).get('/api/v1/auth/me').set('Cookie', cookie);

    expect(me.body.user.name).toBe('Renamed');
  });

  it('trims spaces around the name', async () => {
    const res = await patchMe(cookie, { name: '   Tran B  ' });

    expect(res.body.user.name).toBe('Tran B');
  });

  it('accepts a name of exactly 100 characters', async () => {
    expect((await patchMe(cookie, { name: 'n'.repeat(100) })).status).toBe(200);
  });

  it('cannot change the email or the role', async () => {
    const res = await patchMe(cookie, { name: 'Me', email: 'other@x.vn', role: 'ADMIN' });

    expect(res.status).toBe(200);
    expect(res.body.user).toMatchObject({ email: 'student@x.vn', role: 'STUDENT' });
    expect(repo.rows[0]).toMatchObject({ email: 'student@x.vn', role: 'STUDENT' });
  });

  it('changes only the signed-in user', async () => {
    repo.seed('other@x.vn', 'other-pass');
    await patchMe(cookie, { name: 'Changed' });

    expect(repo.rows[1].name).toBe('other');
  });

  it.each([
    ['name is missing', {}],
    ['name is empty', { name: '' }],
    ['name is only spaces', { name: '    ' }],
    ['name is over 100 characters', { name: 'n'.repeat(101) }],
    ['name is not a string', { name: 42 }],
  ])('returns 400 VALIDATION_ERROR when %s', async (_case, body) => {
    const res = await patchMe(cookie, body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(repo.rows[0].name).toBe('student');
  });
});

describe('PUT /api/v1/me/password (change password)', () => {
  let cookie: string;
  beforeEach(async () => {
    repo.seed('student@x.vn', 'old-password');
    cookie = await signIn('student@x.vn', 'old-password');
  });

  it('returns 401 without a session', async () => {
    const res = await putPassword(null, {
      currentPassword: 'old-password',
      newPassword: 'new-password',
    });

    expect(res.status).toBe(401);
    expect(repo.rows[0].passwordHash).toBe('hashed:old-password');
  });

  it('saves the hash of the new password', async () => {
    const res = await putPassword(cookie, {
      currentPassword: 'old-password',
      newPassword: 'new-password',
    });

    expect(res.status).toBe(204);
    expect(repo.rows[0].passwordHash).toBe('hashed:new-password');
  });

  it('lets the user sign in with the new password and not the old one', async () => {
    await putPassword(cookie, { currentPassword: 'old-password', newPassword: 'new-password' });

    expect((await login('student@x.vn', 'new-password')).status).toBe(200);
    expect((await login('student@x.vn', 'old-password')).status).toBe(401);
  });

  it('rejects a wrong current password and keeps the old one', async () => {
    const res = await putPassword(cookie, {
      currentPassword: 'not-my-password',
      newPassword: 'new-password',
    });

    expect(res.status).toBe(400);
    expect(res.body.error).toMatchObject({
      code: 'VALIDATION_ERROR',
      message: 'Current password is incorrect',
      details: { fields: [{ path: ['currentPassword'] }] },
    });
    expect(repo.rows[0].passwordHash).toBe('hashed:old-password');
  });

  it('keeps the session after a wrong current password', async () => {
    await putPassword(cookie, { currentPassword: 'not-my-password', newPassword: 'new-password' });

    expect((await request(app).get('/api/v1/auth/me').set('Cookie', cookie)).status).toBe(200);
  });

  it.each([
    ['current password is missing', { newPassword: 'new-password' }],
    ['current password is empty', { currentPassword: '', newPassword: 'new-password' }],
    ['new password is missing', { currentPassword: 'old-password' }],
    [
      'new password is under 8 characters',
      { currentPassword: 'old-password', newPassword: 'short' },
    ],
    [
      'new password is over 72 characters',
      { currentPassword: 'old-password', newPassword: 'p'.repeat(73) },
    ],
    ['new password is not a string', { currentPassword: 'old-password', newPassword: 12345678 }],
  ])('returns 400 VALIDATION_ERROR when %s', async (_case, body) => {
    const res = await putPassword(cookie, body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(repo.rows[0].passwordHash).toBe('hashed:old-password');
  });

  it('returns 403 for an account locked after signing in', async () => {
    repo.rows[0].locked = true;
    const res = await putPassword(cookie, {
      currentPassword: 'old-password',
      newPassword: 'new-password',
    });

    expect(res.status).toBe(403);
    expect(repo.rows[0].passwordHash).toBe('hashed:old-password');
  });
});

describe('change password with the real bcrypt encoder', () => {
  it('verifies the current password and stores a bcrypt hash of the new one (NFR-04)', async () => {
    const hasher = new BcryptPasswordHasher();
    build(hasher);
    const account = repo.seed('student@x.vn', 'unused');
    account.passwordHash = await hasher.hash('old-password');
    const cookie = await signIn('student@x.vn', 'old-password');

    const wrong = await putPassword(cookie, {
      currentPassword: 'bad-password',
      newPassword: 'new-password',
    });
    const ok = await putPassword(cookie, {
      currentPassword: 'old-password',
      newPassword: 'new-password',
    });

    expect(wrong.status).toBe(400);
    expect(ok.status).toBe(204);
    expect(account.passwordHash).toMatch(/^\$2b\$10\$/);
    expect(account.passwordHash).not.toContain('new-password');
    expect(await bcrypt.compare('new-password', account.passwordHash)).toBe(true);
  });
});

describe('Student Code (MSSV)', () => {
  let cookie: string;
  beforeEach(async () => {
    repo.seed('a@x.vn', 'student-pass');
    cookie = await signIn('a@x.vn', 'student-pass');
  });

  it('is saved in upper case, kept when left out, and cannot be cleared', async () => {
    const saved = await patchMe(cookie, { name: 'An', studentCode: ' b20990001 ' });
    expect(saved.body.user.studentCode).toBe('B20990001');
    expect((await patchMe(cookie, { name: 'An' })).body.user.studentCode).toBe('B20990001');
    expect((await patchMe(cookie, { name: 'An', studentCode: '' })).status).toBe(400);
  });

  it('is required at sign-up, except for an Instructor who sends null', async () => {
    const register = (body: object) =>
      request(app)
        .post('/api/v1/auth/register')
        .send({ name: 'C', email: 'c@x.vn', password: 'student-pass', ...body });
    expect((await register({})).status).toBe(400);
    expect((await register({ studentCode: '' })).status).toBe(400);
    const instructor = await register({ studentCode: null });
    expect(instructor.status).toBe(201);
    expect(instructor.body.user).toMatchObject({ role: 'STUDENT', studentCode: null });
  });

  it('is unique, both in the profile and at sign-up', async () => {
    repo.seed('b@x.vn', 'student-pass').studentCode = '20990002';
    const own = await patchMe(cookie, { name: 'An', studentCode: '20990002' });
    expect(own.status).toBe(409);
    expect(own.body.error.details.reason).toBe('STUDENT_CODE_TAKEN');

    const register = (email: string, studentCode: string) =>
      request(app)
        .post('/api/v1/auth/register')
        .send({ name: 'C', email, password: 'student-pass', studentCode });
    expect((await register('c@x.vn', '20990002')).body.error.details.reason).toBe(
      'STUDENT_CODE_TAKEN',
    );
    expect((await register('c@x.vn', '20990003')).body.user.studentCode).toBe('20990003');
  });

  it.each(['1234', 'x'.repeat(21), '2099-001'])('refuses %j', async (studentCode) => {
    expect((await patchMe(cookie, { name: 'An', studentCode })).status).toBe(400);
  });
});
