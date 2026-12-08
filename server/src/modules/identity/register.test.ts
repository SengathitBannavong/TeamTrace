import bcrypt from 'bcrypt';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import { HealthService } from '../health/service/HealthService.js';
import { EmailAlreadyRegisteredError, type NewUser, type User } from './domain/User.js';
import type { IUserRepository } from './repository/UserRepository.js';
import { AuthService } from './service/AuthService.js';
import { BCRYPT_COST, BcryptPasswordHasher } from './service/PasswordHasher.js';

class InMemoryUserRepository implements IUserRepository {
  readonly rows: (NewUser & { id: string })[] = [];

  async existsByEmail(email: string): Promise<boolean> {
    return this.rows.some((r) => r.email === email);
  }

  async create(user: NewUser): Promise<User> {
    if (this.rows.some((r) => r.email === user.email)) {
      throw new EmailAlreadyRegisteredError(user.email);
    }
    const row = { ...user, id: `user-${this.rows.length + 1}` };
    this.rows.push(row);
    return { id: row.id, name: row.name, email: row.email, role: row.role };
  }
}

const fakeHasher = { hash: async (plain: string) => `hashed:${plain}` };

const valid = { name: 'Nguyen Van A', email: 'a@student.edu.vn', password: 'secret123' };

let repo: InMemoryUserRepository;
const app = () =>
  createApp({
    health: new HealthService({ databaseUp: async () => true }),
    auth: new AuthService(repo, fakeHasher),
  });
const register = (body: unknown) =>
  request(app())
    .post('/api/v1/auth/register')
    .send(body as object);

beforeEach(() => {
  repo = new InMemoryUserRepository();
});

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

describe('BcryptPasswordHasher', () => {
  it('produces a bcrypt hash with cost ≥ 10 that verifies the password (NFR-04)', async () => {
    const hash = await new BcryptPasswordHasher().hash(valid.password);

    expect(BCRYPT_COST).toBeGreaterThanOrEqual(10);
    expect(hash).not.toBe(valid.password);
    expect(bcrypt.getRounds(hash)).toBe(BCRYPT_COST);
    expect(await bcrypt.compare(valid.password, hash)).toBe(true);
    expect(await bcrypt.compare('wrong-password', hash)).toBe(false);
  });
});
