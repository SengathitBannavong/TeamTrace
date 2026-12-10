import { randomUUID } from 'node:crypto';
import type express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import { SESSION_COOKIE } from '../../common/http/AuthMiddleware.js';
import { FakeGitHubOAuth } from '../../subsystem/github/FakeGitHubOAuth.js';
import { HealthService } from '../health/service/HealthService.js';
import { AuthService, type Role } from '../identity/service/AuthService.js';
import { JwtTokenService } from '../identity/service/TokenService.js';
import { UserService } from '../identity/service/UserService.js';
import { FakeHasher, InMemoryUserRepository } from '../identity/testing/fakes.js';
import { GitAccountService } from './service/GitAccountService.js';
import { GitHubOAuthState } from './service/GitHubOAuthState.js';
import { InMemoryGitAccountRepository } from './testing/fakes.js';

const SECRET = 'test-secret-that-is-at-least-32-characters';
const settings = { clientId: 'cid', callbackUrl: 'http://localhost/api/v1/github/oauth/callback' };

let users: InMemoryUserRepository;
let tokens: JwtTokenService;
let accounts: InMemoryGitAccountRepository;
let oauth: FakeGitHubOAuth;
let state: GitHubOAuthState;
let alice: { id: string; cookie: string };
let bob: { id: string; cookie: string };

function signedIn(role: Role) {
  const account = users.seed(`${randomUUID()}@uni.edu`, 'secret-pass', role);
  account.id = randomUUID();
  return { id: account.id, cookie: `${SESSION_COOKIE}=${tokens.issue(account.id).token}` };
}

function build(configured = true): express.Express {
  const hasher = new FakeHasher();
  return createApp({
    health: new HealthService({ databaseUp: async () => true }),
    auth: new AuthService(users, hasher, tokens),
    users: new UserService(users, hasher),
    gitAccount: new GitAccountService(accounts, oauth, state, configured ? settings : null),
  });
}

let app: express.Express;

beforeEach(() => {
  users = new InMemoryUserRepository();
  tokens = new JwtTokenService(SECRET, 8);
  accounts = new InMemoryGitAccountRepository();
  oauth = new FakeGitHubOAuth();
  state = new GitHubOAuthState(SECRET);
  alice = signedIn('STUDENT');
  bob = signedIn('STUDENT');
  oauth.identities.set('code-a', { githubUserId: 1, login: 'alice-gh' });
  oauth.identities.set('code-a2', { githubUserId: 2, login: 'alice-two' });
  app = build();
});

const callback = (cookie: string, params: Record<string, string>) =>
  request(app).get('/api/v1/github/oauth/callback').query(params).set('Cookie', cookie);
const start = (cookie: string, returnTo?: string) =>
  request(app)
    .get('/api/v1/github/oauth/start')
    .query(returnTo === undefined ? {} : { returnTo })
    .set('Cookie', cookie);
const stateOf = (userId: string, returnTo = '/profile') => state.sign({ userId, returnTo });

describe('GET /github/oauth/start', () => {
  it('redirects to GitHub with a signed state bound to the user', async () => {
    const res = await start(alice.cookie, '/profile');
    expect(res.status).toBe(302);
    const url = new URL(res.headers.location);
    expect(url.origin + url.pathname).toBe('https://github.com/login/oauth/authorize');
    expect(url.searchParams.get('client_id')).toBe('cid');
    expect(url.searchParams.get('scope')).toBeNull();
    expect(state.verify(url.searchParams.get('state'))).toEqual({
      userId: alice.id,
      returnTo: '/profile',
    });
  });

  it.each(['https://evil.example/x', '//evil.example', '/\\evil.example', 'javascript:alert(1)'])(
    'replaces the unsafe returnTo %s',
    async (returnTo) => {
      const res = await start(alice.cookie, returnTo);
      const s = new URL(res.headers.location).searchParams.get('state');
      expect(state.verify(s)?.returnTo).toBe('/profile');
    },
  );

  it('answers 401 without a session and 403 for non-Students', async () => {
    expect((await request(app).get('/api/v1/github/oauth/start')).status).toBe(401);
    expect((await start(signedIn('INSTRUCTOR').cookie)).status).toBe(403);
  });

  it('answers 503 when OAuth is not configured', async () => {
    app = build(false);
    const res = await start(alice.cookie);
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
  });
});

describe('GET /github/oauth/callback', () => {
  it('stores the Linked GitHub Account and redirects with ?github=linked (AC1)', async () => {
    const res = await callback(alice.cookie, { code: 'code-a', state: stateOf(alice.id) });
    expect(res.status).toBe(302);
    expect(res.headers.location).toBe('/profile?github=linked');
    expect(accounts.rows).toMatchObject([
      { userId: alice.id, githubUserId: 1, githubLogin: 'alice-gh' },
    ]);
  });

  it('rejects an account already linked to another Student (AC2)', async () => {
    await callback(alice.cookie, { code: 'code-a', state: stateOf(alice.id) });
    const res = await callback(bob.cookie, { code: 'code-a', state: stateOf(bob.id) });
    expect(res.headers.location).toBe('/profile?github=taken');
    expect(accounts.rows).toHaveLength(1);
    expect(accounts.rows[0].userId).toBe(alice.id);
  });

  it('goes back with ?github=denied when the Student refuses on GitHub (AC3)', async () => {
    const res = await callback(alice.cookie, { error: 'access_denied', state: stateOf(alice.id) });
    expect(res.headers.location).toBe('/profile?github=denied');
    expect(accounts.rows).toHaveLength(0);
  });

  it('keeps the returnTo query and linking twice is a no-op', async () => {
    const s = stateOf(alice.id, '/profile?tab=1');
    await callback(alice.cookie, { code: 'code-a', state: s });
    const linkedAt = accounts.rows[0].linkedAt;
    const res = await callback(alice.cookie, { code: 'code-a', state: s });
    expect(res.headers.location).toBe('/profile?tab=1&github=linked');
    expect(accounts.rows[0].linkedAt).toBe(linkedAt);
  });

  it('replaces the link when the Student links a different account', async () => {
    await callback(alice.cookie, { code: 'code-a', state: stateOf(alice.id) });
    await callback(alice.cookie, { code: 'code-a2', state: stateOf(alice.id) });
    expect(accounts.rows).toMatchObject([{ userId: alice.id, githubLogin: 'alice-two' }]);
  });

  it('answers ?github=error for tampered, expired, foreign or missing state', async () => {
    const expired = new GitHubOAuthState(SECRET);
    const old = expired.sign({ userId: alice.id, returnTo: '/profile' }).slice(0, -2) + 'xx';
    const otherKey = new GitHubOAuthState('another-secret-that-is-at-least-32-chars').sign({
      userId: alice.id,
      returnTo: '/profile',
    });
    // A session token must not pass as a state token either.
    const sessionToken = tokens.issue(alice.id).token;
    for (const s of [old, otherKey, sessionToken, stateOf(bob.id), 'junk', undefined]) {
      const res = await callback(alice.cookie, { code: 'code-a', ...(s ? { state: s } : {}) });
      expect(res.status).toBe(302);
      expect(res.headers.location).toBe('/profile?github=error');
    }
    expect(accounts.rows).toHaveLength(0);
  });

  it('rejects an expired state', async () => {
    const jwt = (await import('jsonwebtoken')).default;
    const { createHmac } = await import('node:crypto');
    const key = createHmac('sha256', SECRET).update('github-oauth-state').digest();
    const s = jwt.sign({ userId: alice.id, returnTo: '/profile' }, key, { expiresIn: -10 });
    const res = await callback(alice.cookie, { code: 'code-a', state: s });
    expect(res.headers.location).toBe('/profile?github=error');
  });

  it('answers ?github=error when GitHub rejects the code', async () => {
    const res = await callback(alice.cookie, { code: 'bad', state: stateOf(alice.id) });
    expect(res.headers.location).toBe('/profile?github=error');
  });

  it('never redirects off-site even if the state carries an absolute returnTo', async () => {
    const res = await callback(alice.cookie, {
      code: 'code-a',
      state: stateOf(alice.id, 'https://evil.example'),
    });
    expect(res.headers.location).toBe('/profile?github=linked');
  });

  it('sends a signed-out browser to /login and non-Students away', async () => {
    expect((await request(app).get('/api/v1/github/oauth/callback')).headers.location).toBe(
      '/login',
    );
    const teacher = signedIn('INSTRUCTOR');
    const res = await callback(teacher.cookie, { code: 'code-a', state: stateOf(teacher.id) });
    expect(res.headers.location).toBe('/?github=error');
  });
});

describe('/me/github', () => {
  it('shows the link, then unlinks it (AC4)', async () => {
    await callback(alice.cookie, { code: 'code-a', state: stateOf(alice.id) });
    const got = await request(app).get('/api/v1/me/github').set('Cookie', alice.cookie);
    expect(got.status).toBe(200);
    expect(got.body.githubLogin).toBe('alice-gh');
    expect(got.body).not.toHaveProperty('githubUserId');

    const del = await request(app).delete('/api/v1/me/github').set('Cookie', alice.cookie);
    expect(del.status).toBe(204);
    expect(accounts.rows).toHaveLength(0);
    expect(
      (await request(app).delete('/api/v1/me/github').set('Cookie', alice.cookie)).status,
    ).toBe(404);
    expect((await request(app).get('/api/v1/me/github').set('Cookie', alice.cookie)).status).toBe(
      404,
    );
  });

  it('frees the GitHub account for another Student after unlinking', async () => {
    await callback(alice.cookie, { code: 'code-a', state: stateOf(alice.id) });
    await request(app).delete('/api/v1/me/github').set('Cookie', alice.cookie);
    const res = await callback(bob.cookie, { code: 'code-a', state: stateOf(bob.id) });
    expect(res.headers.location).toBe('/profile?github=linked');
  });

  it('requires a session and the Student role', async () => {
    expect((await request(app).delete('/api/v1/me/github')).status).toBe(401);
    const teacher = signedIn('INSTRUCTOR');
    expect(
      (await request(app).delete('/api/v1/me/github').set('Cookie', teacher.cookie)).status,
    ).toBe(403);
    expect((await request(app).get('/api/v1/me/github').set('Cookie', teacher.cookie)).status).toBe(
      403,
    );
  });
});
