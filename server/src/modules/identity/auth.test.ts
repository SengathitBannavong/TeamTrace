import bcrypt from 'bcrypt';
import cookieParser from 'cookie-parser';
import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import { authenticate, requireRole, sessionUser } from '../../common/http/AuthMiddleware.js';
import { errorHandler } from '../../common/http/errors.js';
import { HealthService } from '../health/service/HealthService.js';
import {
  EmailAlreadyRegisteredError,
  type NewUser,
  type Role,
  type User,
  type UserAccount,
} from './domain/User.js';
import type { IUserRepository } from './repository/UserRepository.js';
import { AuthService } from './service/AuthService.js';
import {
  BCRYPT_COST,
  BcryptPasswordHasher,
  type IPasswordHasher,
} from './service/PasswordHasher.js';
import { JwtTokenService } from './service/TokenService.js';

class InMemoryUserRepository implements IUserRepository {
  readonly rows: UserAccount[] = [];

  async existsByEmail(email: string): Promise<boolean> {
    return this.rows.some((r) => r.email === email);
  }

  async findAccountByEmail(email: string): Promise<UserAccount | null> {
    return this.rows.find((r) => r.email === email) ?? null;
  }

  async findAccountById(id: string): Promise<UserAccount | null> {
    return this.rows.find((r) => r.id === id) ?? null;
  }

  async create(user: NewUser): Promise<User> {
    if (this.rows.some((r) => r.email === user.email)) {
      throw new EmailAlreadyRegisteredError(user.email);
    }
    const row = { ...user, id: `user-${this.rows.length + 1}`, locked: false };
    this.rows.push(row);
    return { id: row.id, name: row.name, email: row.email, role: row.role };
  }

  seed(email: string, password: string, role: Role = 'STUDENT', locked = false): UserAccount {
    const row = {
      id: `user-${this.rows.length + 1}`,
      name: email.split('@')[0],
      email,
      role,
      locked,
      passwordHash: `hashed:${password}`,
    };
    this.rows.push(row);
    return row;
  }
}

class FakeHasher implements IPasswordHasher {
  readonly verified: (string | null)[] = [];
  async hash(plain: string) {
    return `hashed:${plain}`;
  }
  async verify(plain: string, hash: string | null) {
    this.verified.push(hash);
    return hash === `hashed:${plain}`;
  }
}

const SECRET = 'test-secret-that-is-at-least-32-characters';
const HOUR = 3600_000;
const valid = { name: 'Nguyen Van A', email: 'a@student.edu.vn', password: 'secret123' };

let repo: InMemoryUserRepository;
let hasher: FakeHasher;
let clock: number;
let tokens: JwtTokenService;
let service: AuthService;
let app: express.Express;

beforeEach(() => {
  repo = new InMemoryUserRepository();
  hasher = new FakeHasher();
  clock = Date.UTC(2026, 11, 8, 8, 0, 0);
  tokens = new JwtTokenService(SECRET, 8, () => clock);
  service = new AuthService(repo, hasher, tokens);
  app = createApp({ health: new HealthService({ databaseUp: async () => true }), auth: service });
});

const register = (body: unknown) =>
  request(app)
    .post('/api/v1/auth/register')
    .send(body as object);
const login = (email: string, password: string) =>
  request(app).post('/api/v1/auth/login').send({ email, password });
const me = (cookie?: string) => {
  const req = request(app).get('/api/v1/auth/me');
  return cookie ? req.set('Cookie', cookie) : req;
};
const setCookie = (res: request.Response): string[] => {
  const header = res.headers['set-cookie'] as unknown as string[] | undefined;
  return header ?? [];
};
const sessionCookie = (res: request.Response) => setCookie(res)[0].split(';')[0];
const cookieFor = (token: string) => `teamtrace_session=${token}`;

async function signIn(email: string, password: string): Promise<string> {
  const res = await login(email, password);
  expect(res.status).toBe(200);
  return sessionCookie(res);
}

describe('POST /api/v1/auth/register', () => {
  it('creates a Student account and returns it without the password', async () => {
    const res = await register(valid);

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      user: { id: 'user-1', name: valid.name, email: valid.email, role: 'STUDENT' },
    });
    expect(JSON.stringify(res.body)).not.toContain(valid.password);
  });

  it('stores the hashed password, never the plain one', async () => {
    await register(valid);

    expect(repo.rows[0].passwordHash).toBe(`hashed:${valid.password}`);
  });

  it('assigns STUDENT even when the body asks for another role', async () => {
    const res = await register({ ...valid, role: 'ADMIN' });

    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('STUDENT');
    expect(repo.rows[0].role).toBe('STUDENT');
  });

  it('trims the name and normalises the email', async () => {
    const res = await register({ ...valid, name: '  Tran B  ', email: '  B@Student.EDU.vn ' });

    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ name: 'Tran B', email: 'b@student.edu.vn' });
  });

  it('returns 409 CONFLICT when the email is already registered', async () => {
    await register(valid);
    const res = await register({ ...valid, name: 'Someone Else', email: 'A@Student.edu.vn' });

    expect(res.status).toBe(409);
    expect(res.body.error).toMatchObject({ code: 'CONFLICT', details: { reason: 'EMAIL_TAKEN' } });
    expect(repo.rows).toHaveLength(1);
  });

  it('returns 409 when a concurrent registration takes the email first', async () => {
    repo.existsByEmail = async () => false;
    await register(valid);
    const res = await register(valid);

    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CONFLICT');
  });

  it.each([
    ['name is missing', { email: valid.email, password: valid.password }],
    ['name is blank', { ...valid, name: '   ' }],
    ['name is over 100 characters', { ...valid, name: 'x'.repeat(101) }],
    ['email is missing', { name: valid.name, password: valid.password }],
    ['email is malformed', { ...valid, email: 'not-an-email' }],
    ['email is over 255 characters', { ...valid, email: `${'a'.repeat(250)}@x.com` }],
    ['password is missing', { name: valid.name, email: valid.email }],
    ['password is under 8 characters', { ...valid, password: '1234567' }],
    ['password is over 72 characters', { ...valid, password: 'p'.repeat(73) }],
    ['password is not a string', { ...valid, password: 12345678 }],
  ])('returns 400 VALIDATION_ERROR when %s', async (_case, body) => {
    const res = await register(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(repo.rows).toHaveLength(0);
  });

  it('accepts the password length bounds 8 and 72', async () => {
    expect((await register({ ...valid, password: 'p'.repeat(8) })).status).toBe(201);
    const res = await register({ ...valid, email: 'c@x.vn', password: 'p'.repeat(72) });
    expect(res.status).toBe(201);
  });
});

describe('POST /api/v1/auth/login', () => {
  beforeEach(() => {
    repo.seed('student@x.vn', 'student-pass');
  });

  it('signs in with email and password and sets the session cookie', async () => {
    const res = await login('student@x.vn', 'student-pass');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      user: { id: 'user-1', name: 'student', email: 'student@x.vn', role: 'STUDENT' },
    });
    expect(JSON.stringify(res.body)).not.toContain('hashed:');
    const [cookie] = setCookie(res);
    expect(cookie).toMatch(/^teamtrace_session=[\w-]+\.[\w-]+\.[\w-]+;/);
    expect(cookie).toMatch(/HttpOnly/);
    expect(cookie).toMatch(/Secure/);
    expect(cookie).toMatch(/SameSite=Lax/);
  });

  it('issues an HS256 JWT that expires after 8 hours (NFR-09)', async () => {
    const res = await login('student@x.vn', 'student-pass');
    const token = sessionCookie(res).split('=')[1];
    const decoded = jwt.decode(token, { complete: true })!;
    const payload = decoded.payload as jwt.JwtPayload;

    expect(decoded.header.alg).toBe('HS256');
    expect(payload.sub).toBe('user-1');
    expect(payload.exp! * 1000 - clock).toBe(8 * HOUR);
    expect(setCookie(res)[0]).toContain(`Expires=${new Date(clock + 8 * HOUR).toUTCString()}`);
  });

  it('matches the email case-insensitively', async () => {
    expect((await login('  Student@X.vn ', 'student-pass')).status).toBe(200);
  });

  it('returns the role so the web app can redirect', async () => {
    repo.seed('teacher@x.vn', 'teacher-pass', 'INSTRUCTOR');
    repo.seed('admin@x.vn', 'admin-pass', 'ADMIN');

    expect((await login('teacher@x.vn', 'teacher-pass')).body.user.role).toBe('INSTRUCTOR');
    expect((await login('admin@x.vn', 'admin-pass')).body.user.role).toBe('ADMIN');
  });

  it('rejects a wrong password with 401 and sets no cookie', async () => {
    const res = await login('student@x.vn', 'wrong-pass');

    expect(res.status).toBe(401);
    expect(res.body.error).toMatchObject({
      code: 'UNAUTHENTICATED',
      message: 'Email or password is incorrect',
    });
    expect(setCookie(res)).toEqual([]);
  });

  it('answers an unknown email exactly like a wrong password (no account enumeration)', async () => {
    const wrongPassword = await login('student@x.vn', 'wrong-pass');
    const unknownEmail = await login('nobody@x.vn', 'student-pass');

    expect(unknownEmail.status).toBe(wrongPassword.status);
    expect(unknownEmail.body).toEqual(wrongPassword.body);
    expect(hasher.verified.at(-1)).toBeNull();
  });

  it('rejects a locked account with 403 ACCOUNT_LOCKED and sets no cookie', async () => {
    repo.seed('locked@x.vn', 'locked-pass', 'STUDENT', true);
    const res = await login('locked@x.vn', 'locked-pass');

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
    expect(setCookie(res)).toEqual([]);
  });

  it('does not reveal that an account is locked without the right password', async () => {
    repo.seed('locked@x.vn', 'locked-pass', 'STUDENT', true);
    const res = await login('locked@x.vn', 'wrong-pass');

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it.each([
    ['email is missing', { password: 'student-pass' }],
    ['email is malformed', { email: 'student', password: 'student-pass' }],
    ['password is missing', { email: 'student@x.vn' }],
    ['password is under 8 characters', { email: 'student@x.vn', password: 'short' }],
    ['password is over 72 characters', { email: 'student@x.vn', password: 'p'.repeat(73) }],
  ])('returns 400 VALIDATION_ERROR when %s', async (_case, body) => {
    const res = await request(app).post('/api/v1/auth/login').send(body);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});

describe('GET /api/v1/auth/me', () => {
  it('returns the signed-in user', async () => {
    repo.seed('student@x.vn', 'student-pass');
    const res = await me(await signIn('student@x.vn', 'student-pass'));

    expect(res.status).toBe(200);
    expect(res.body.user).toEqual({
      id: 'user-1',
      name: 'student',
      email: 'student@x.vn',
      role: 'STUDENT',
    });
  });

  it('returns 401 without a session cookie', async () => {
    const res = await me();

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('returns 401 for a tampered token', async () => {
    repo.seed('student@x.vn', 'student-pass');
    const cookie = await signIn('student@x.vn', 'student-pass');
    const [header, , signature] = cookie.split('=')[1].split('.');
    const forgedPayload = Buffer.from(JSON.stringify({ sub: 'user-1', role: 'ADMIN' })).toString(
      'base64url',
    );

    expect((await me(cookieFor(`${header}.${forgedPayload}.${signature}`))).status).toBe(401);
    expect((await me(cookieFor('not-a-jwt'))).status).toBe(401);
  });

  it('returns 401 for a token signed with another secret or with alg "none"', async () => {
    repo.seed('student@x.vn', 'student-pass');
    const claims = { sub: 'user-1', jti: 'x', exp: Math.floor(clock / 1000) + 3600 };
    const otherSecret = jwt.sign(claims, 'another-secret-another-secret-another');
    const unsigned = jwt.sign(claims, null, { algorithm: 'none' });

    expect((await me(cookieFor(otherSecret))).status).toBe(401);
    expect((await me(cookieFor(unsigned))).status).toBe(401);
  });

  it('returns 401 once the session has expired', async () => {
    repo.seed('student@x.vn', 'student-pass');
    const cookie = await signIn('student@x.vn', 'student-pass');

    clock += 8 * HOUR - 1000;
    expect((await me(cookie)).status).toBe(200);
    clock += 2000;
    expect((await me(cookie)).status).toBe(401);
  });

  it('returns 403 ACCOUNT_LOCKED when the account is locked after signing in', async () => {
    const account = repo.seed('student@x.vn', 'student-pass');
    const cookie = await signIn('student@x.vn', 'student-pass');
    account.locked = true;

    const res = await me(cookie);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('ACCOUNT_LOCKED');
  });

  it('reflects a role change without signing in again', async () => {
    const account = repo.seed('teacher@x.vn', 'teacher-pass');
    const cookie = await signIn('teacher@x.vn', 'teacher-pass');
    account.role = 'INSTRUCTOR';

    expect((await me(cookie)).body.user.role).toBe('INSTRUCTOR');
  });
});

describe('POST /api/v1/auth/logout', () => {
  beforeEach(() => {
    repo.seed('student@x.vn', 'student-pass');
  });

  it('clears the cookie and invalidates the token', async () => {
    const cookie = await signIn('student@x.vn', 'student-pass');
    const res = await request(app).post('/api/v1/auth/logout').set('Cookie', cookie);

    expect(res.status).toBe(204);
    expect(setCookie(res)[0]).toMatch(/^teamtrace_session=;.*Expires=Thu, 01 Jan 1970/);
    const reused = await me(cookie);
    expect(reused.status).toBe(401);
    expect(reused.body.error.code).toBe('UNAUTHENTICATED');
  });

  it('ends only that session; other sessions of the user stay signed in', async () => {
    const laptop = await signIn('student@x.vn', 'student-pass');
    const phone = await signIn('student@x.vn', 'student-pass');
    await request(app).post('/api/v1/auth/logout').set('Cookie', laptop);

    expect((await me(laptop)).status).toBe(401);
    expect((await me(phone)).status).toBe(200);
  });

  it('returns 401 without a session', async () => {
    expect((await request(app).post('/api/v1/auth/logout')).status).toBe(401);
  });

  it('allows signing in again after signing out', async () => {
    const first = await signIn('student@x.vn', 'student-pass');
    await request(app).post('/api/v1/auth/logout').set('Cookie', first);

    expect((await me(await signIn('student@x.vn', 'student-pass'))).status).toBe(200);
  });
});

describe('AuthMiddleware: role-based access (NFR-05)', () => {
  const protectedApp = () =>
    express()
      .use(cookieParser())
      .get('/admin-only', authenticate(service), requireRole('ADMIN'), (_req, res) => {
        res.json({ ok: true });
      })
      .get('/staff', authenticate(service), requireRole('INSTRUCTOR', 'ADMIN'), (_req, res) => {
        res.json({ role: sessionUser(res).role });
      })
      .use(errorHandler);

  beforeEach(() => {
    repo.seed('student@x.vn', 'student-pass', 'STUDENT');
    repo.seed('teacher@x.vn', 'teacher-pass', 'INSTRUCTOR');
    repo.seed('admin@x.vn', 'admin-pass', 'ADMIN');
  });

  it('returns 401 without a session', async () => {
    const res = await request(protectedApp()).get('/admin-only');

    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
  });

  it.each([
    ['student@x.vn', 'student-pass', '/admin-only', 403],
    ['teacher@x.vn', 'teacher-pass', '/admin-only', 403],
    ['admin@x.vn', 'admin-pass', '/admin-only', 200],
    ['student@x.vn', 'student-pass', '/staff', 403],
    ['teacher@x.vn', 'teacher-pass', '/staff', 200],
    ['admin@x.vn', 'admin-pass', '/staff', 200],
  ])('%s on %s → %i', async (email, password, path, status) => {
    const res = await request(protectedApp())
      .get(path)
      .set('Cookie', await signIn(email, password));

    expect(res.status).toBe(status);
    if (status === 403) expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('uses the current role from the database, not the one at sign-in', async () => {
    const cookie = await signIn('student@x.vn', 'student-pass');
    repo.rows[0].role = 'ADMIN';

    expect((await request(protectedApp()).get('/admin-only').set('Cookie', cookie)).status).toBe(
      200,
    );
  });
});

describe('BcryptPasswordHasher', () => {
  const hasher = new BcryptPasswordHasher();

  it('produces a bcrypt hash with cost ≥ 10 that verifies the password (NFR-04)', async () => {
    const hash = await hasher.hash(valid.password);

    expect(BCRYPT_COST).toBeGreaterThanOrEqual(10);
    expect(hash).not.toBe(valid.password);
    expect(bcrypt.getRounds(hash)).toBe(BCRYPT_COST);
    expect(await hasher.verify(valid.password, hash)).toBe(true);
    expect(await hasher.verify('wrong-password', hash)).toBe(false);
  });

  it('returns false for a missing hash, even for the dummy password', async () => {
    expect(await hasher.verify('teamtrace-dummy-password', null)).toBe(false);
  });
});
