import { randomUUID } from 'node:crypto';
import type express from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import { SESSION_COOKIE } from '../../common/http/AuthMiddleware.js';
import { AppError } from '../../common/http/errors.js';
import { FakeGitSource } from '../../subsystem/github/FakeGitSource.js';
import { UnconfiguredGitSource } from '../../subsystem/github/UnconfiguredGitSource.js';
import { HealthService } from '../health/service/HealthService.js';
import { AuthService, type Role } from '../identity/service/AuthService.js';
import { JwtTokenService } from '../identity/service/TokenService.js';
import { UserService } from '../identity/service/UserService.js';
import { FakeHasher, InMemoryUserRepository } from '../identity/testing/fakes.js';
import { GroupService } from '../project/service/GroupService.js';
import { InMemoryGroupRepository } from '../project/testing/groupFakes.js';
import type { SyncRun } from './domain/SyncRun.js';
import { GitRepositoryService } from './service/GitRepositoryService.js';
import type { IGitSyncService } from './service/GitSyncService.js';
import { InMemoryGitAccountRepository, InMemoryRepositoryLinkRepository } from './testing/fakes.js';

class StubSync implements Pick<IGitSyncService, 'startSync'> {
  readonly started: string[] = [];
  running = false;
  async startSync(id: string): Promise<SyncRun> {
    if (this.running) throw new AppError('ALREADY_RUNNING', 'A GitHub sync is already running');
    this.started.push(id);
    return {
      id: `run-${this.started.length}`,
      gitRepositoryId: id,
      trigger: 'MANUAL',
      status: 'RUNNING',
      startedAt: new Date(),
      finishedAt: null,
      error: null,
    };
  }
}

let users: InMemoryUserRepository;
let tokens: JwtTokenService;
let groups: InMemoryGroupRepository;
let links: InMemoryRepositoryLinkRepository;
let accounts: InMemoryGitAccountRepository;
let source: FakeGitSource;
let sync: StubSync;
let app: express.Express;
let projectId: string;
let groupId: string;
let leader: { id: string; cookie: string };
let member: { id: string; cookie: string };
let instructor: { id: string; cookie: string };
let outsider: { id: string; cookie: string };

function signedIn(role: Role) {
  const account = users.seed(`${randomUUID()}@uni.edu`, 'secret-pass', role);
  account.id = randomUUID();
  return { id: account.id, cookie: `${SESSION_COOKIE}=${tokens.issue(account.id).token}` };
}

function build(gitSource: FakeGitSource | UnconfiguredGitSource) {
  const hasher = new FakeHasher();
  const groupService = new GroupService(groups);
  return createApp({
    health: new HealthService({ databaseUp: async () => true }),
    auth: new AuthService(users, hasher, tokens),
    users: new UserService(users, hasher),
    git: new GitRepositoryService(
      links,
      groupService,
      gitSource,
      sync,
      { getUnattributedRatio: async () => 0.25 },
      accounts,
    ),
  });
}

function addGroup(id: string, project: string, leaderId: string, members: string[] = []) {
  groups.groups.push({ id, projectId: project, name: id });
  groups.members.push({ groupId: id, userId: leaderId, isLeader: true, active: true });
  for (const m of members) {
    groups.members.push({ groupId: id, userId: m, isLeader: false, active: true });
  }
  links.groupProject.set(id, project);
}

beforeEach(async () => {
  users = new InMemoryUserRepository();
  tokens = new JwtTokenService('test-secret-that-is-at-least-32-characters', 8);
  groups = new InMemoryGroupRepository();
  links = new InMemoryRepositoryLinkRepository();
  source = new FakeGitSource();
  source.installed = [
    { githubRepoId: 1, fullName: 'org/alpha' },
    { githubRepoId: 2, fullName: 'org/beta' },
  ];
  sync = new StubSync();
  leader = signedIn('STUDENT');
  member = signedIn('STUDENT');
  instructor = signedIn('INSTRUCTOR');
  outsider = signedIn('STUDENT');
  projectId = randomUUID();
  groupId = randomUUID();
  groups.addProject(projectId, [leader.id, member.id], { instructorIds: [instructor.id] });
  addGroup(groupId, projectId, leader.id, [member.id]);
  accounts = new InMemoryGitAccountRepository();
  await accounts.save(leader.id, 1, 'lan');
  app = build(source);
});

const url = (suffix = '', id = groupId) => `/api/v1/groups/${id}/repository${suffix}`;
const link = (cookie: string, githubRepoId: number, id = groupId) =>
  request(app).put(url('', id)).set('Cookie', cookie).send({ githubRepoId });

describe('GET candidates', () => {
  it('lists the repositories the GitHub App can see, for the Leader only', async () => {
    const res = await request(app).get(url('/candidates')).set('Cookie', leader.cookie);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      repositories: source.installed,
      installUrl: 'https://github.com/apps/fake-app/installations/new',
    });

    expect((await request(app).get(url('/candidates')).set('Cookie', member.cookie)).status).toBe(
      403,
    );
    expect(
      (await request(app).get(url('/candidates')).set('Cookie', instructor.cookie)).status,
    ).toBe(403);
    expect((await request(app).get(url('/candidates')).set('Cookie', outsider.cookie)).status).toBe(
      404,
    );
  });

  it('leaves out repositories the Leader cannot write to, and refuses to link them', async () => {
    source.readOnly.add('lan org/beta');
    const res = await request(app).get(url('/candidates')).set('Cookie', leader.cookie);
    expect(res.body.repositories).toEqual([{ githubRepoId: 1, fullName: 'org/alpha' }]);

    const refused = await link(leader.cookie, 2);
    expect(refused.status).toBe(409);
    expect(refused.body.error.details.reason).toBe('NO_REPOSITORY_PERMISSION');
    expect(links.rows).toHaveLength(0);
  });

  it('asks a Leader without a GitHub account to link one first (UC07)', async () => {
    await accounts.remove(leader.id);
    for (const res of [
      await request(app).get(url('/candidates')).set('Cookie', leader.cookie),
      await link(leader.cookie, 1),
    ]) {
      expect(res.status).toBe(409);
      expect(res.body.error.details.reason).toBe('NO_GITHUB_ACCOUNT');
    }
  });

  it('answers 503 when GitHub is not configured', async () => {
    app = build(new UnconfiguredGitSource() as unknown as FakeGitSource);
    const res = await request(app).get(url('/candidates')).set('Cookie', leader.cookie);
    expect(res.status).toBe(503);
    expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE');
  });
});

describe('PUT /groups/:groupId/repository (US-23)', () => {
  it('links an installed repository and starts the first sync (AC1, AC2)', async () => {
    const res = await link(leader.cookie, 1);

    expect(res.status).toBe(200);
    expect(res.body.repository).toEqual({ fullName: 'org/alpha', linkStatus: 'ACTIVE' });
    expect(links.rows).toHaveLength(1);
    expect(sync.started).toEqual([links.rows[0].id]);
  });

  it('refuses a repository the GitHub App is not installed on (AC1)', async () => {
    const res = await link(leader.cookie, 99);

    expect(res.status).toBe(409);
    expect(res.body.error.details.reason).toBe('APP_NOT_INSTALLED');
    expect(links.rows).toHaveLength(0);
    expect(sync.started).toHaveLength(0);
  });

  it('refuses a repository linked to another Group of the same Project (AC3)', async () => {
    const otherLeader = signedIn('STUDENT');
    await accounts.save(otherLeader.id, 2, 'other');
    const other = randomUUID();
    groups.projects[0].memberIds.push(otherLeader.id);
    addGroup(other, projectId, otherLeader.id);
    await link(otherLeader.cookie, 1, other);

    const res = await link(leader.cookie, 1);

    expect(res.status).toBe(409);
    expect(res.body.error.details.reason).toBe('REPOSITORY_ALREADY_LINKED');
    expect(links.rows).toHaveLength(1);
  });

  it('allows the same repository in a Group of another Project', async () => {
    const otherProject = randomUUID();
    const other = randomUUID();
    const otherLeader = signedIn('STUDENT');
    await accounts.save(otherLeader.id, 2, 'other');
    groups.addProject(otherProject, [otherLeader.id]);
    addGroup(other, otherProject, otherLeader.id);
    await link(otherLeader.cookie, 1, other);

    expect((await link(leader.cookie, 1)).status).toBe(200);
  });

  it('replaces the Group repository: one per Group (AC4)', async () => {
    await link(leader.cookie, 1);

    const res = await link(leader.cookie, 2);

    expect(res.status).toBe(200);
    expect(links.rows.map((r) => [r.fullName, r.linkStatus])).toEqual([
      ['org/alpha', 'UNLINKED'],
      ['org/beta', 'ACTIVE'],
    ]);
    expect(sync.started).toHaveLength(2);
  });

  it('reuses the old link when a Group links a repository it had before', async () => {
    await link(leader.cookie, 1);
    await link(leader.cookie, 2);

    await link(leader.cookie, 1);

    expect(links.rows.map((r) => [r.fullName, r.linkStatus])).toEqual([
      ['org/alpha', 'ACTIVE'],
      ['org/beta', 'UNLINKED'],
    ]);
  });

  it('lets another Group of the Project link a repository that was unlinked', async () => {
    await link(leader.cookie, 1);
    await request(app).delete(url()).set('Cookie', leader.cookie);
    const other = randomUUID();
    const otherLeader = signedIn('STUDENT');
    await accounts.save(otherLeader.id, 2, 'other');
    groups.projects[0].memberIds.push(otherLeader.id);
    addGroup(other, groups.projects[0].id, otherLeader.id);

    expect((await link(otherLeader.cookie, 1, other)).status).toBe(200);
  });

  it('is a no-op when the same repository is linked again', async () => {
    await link(leader.cookie, 1);
    expect((await link(leader.cookie, 1)).status).toBe(200);
    expect(sync.started).toHaveLength(1);
  });

  it('is Leader only', async () => {
    expect((await link(member.cookie, 1)).status).toBe(403);
    expect((await link(instructor.cookie, 1)).status).toBe(403);
    expect((await link(outsider.cookie, 1)).status).toBe(404);
    expect(links.rows).toHaveLength(0);
  });

  it('is read-only once the Project is closed (BR-27)', async () => {
    groups.projects[0].status = 'CLOSED';
    const res = await link(leader.cookie, 1);
    expect(res.status).toBe(409);
    expect(res.body.error.details.reason).toBe('PROJECT_CLOSED');
  });

  it('validates the body', async () => {
    const res = await request(app)
      .put(url())
      .set('Cookie', leader.cookie)
      .send({ githubRepoId: 'x' });
    expect(res.status).toBe(400);
  });

  it('requires a session', async () => {
    expect((await request(app).put(url()).send({ githubRepoId: 1 })).status).toBe(401);
  });
});

describe('DELETE /groups/:groupId/repository (AC4)', () => {
  it('lets the Leader unlink and keeps the synced data (spec/05-design.md)', async () => {
    await link(leader.cookie, 1);
    const res = await request(app).delete(url()).set('Cookie', leader.cookie);
    expect(res.status).toBe(204);
    expect(links.rows.map((r) => r.linkStatus)).toEqual(['UNLINKED']);
    expect((await request(app).get(url()).set('Cookie', leader.cookie)).status).toBe(404);
  });

  it('refuses members, Instructors and closed Projects', async () => {
    await link(leader.cookie, 1);
    expect((await request(app).delete(url()).set('Cookie', member.cookie)).status).toBe(403);
    expect((await request(app).delete(url()).set('Cookie', instructor.cookie)).status).toBe(403);
    groups.projects[0].status = 'CLOSED';
    expect((await request(app).delete(url()).set('Cookie', leader.cookie)).status).toBe(409);
    expect(links.rows).toHaveLength(1);
  });
});

describe('GET /groups/:groupId/repository', () => {
  it('shows the status to Members and the Instructor', async () => {
    await link(leader.cookie, 1);
    links.syncedAt = new Date('2026-12-01T00:00:00Z');
    links.lastRunResult = { status: 'SUCCEEDED', error: null };

    for (const who of [leader, member, instructor]) {
      const res = await request(app).get(url()).set('Cookie', who.cookie);
      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        fullName: 'org/alpha',
        linkStatus: 'ACTIVE',
        lastSyncedAt: '2026-12-01T00:00:00.000Z',
        lastRun: { status: 'SUCCEEDED', error: null },
        unattributedRatio: 0.25,
      });
    }
  });

  it('hides the Group from people with no relation to it', async () => {
    expect((await request(app).get(url()).set('Cookie', outsider.cookie)).status).toBe(404);
  });

  it('answers 404 NO_REPOSITORY when nothing is linked', async () => {
    const res = await request(app).get(url()).set('Cookie', member.cookie);
    expect(res.status).toBe(404);
    expect(res.body.error.details.reason).toBe('NO_REPOSITORY');
  });
});

describe('POST /groups/:groupId/repository/sync', () => {
  const syncNow = (cookie: string) => request(app).post(url('/sync')).set('Cookie', cookie);

  it('answers 202 for the Leader and the Instructor', async () => {
    await link(leader.cookie, 1);
    for (const who of [leader, instructor]) {
      const res = await syncNow(who.cookie);
      expect(res.status).toBe(202);
      expect(res.body.status).toBe('RUNNING');
      expect(res.body.syncRunId).toEqual(expect.any(String));
    }
  });

  it('answers 404 without a linked repository', async () => {
    expect((await syncNow(leader.cookie)).status).toBe(404);
  });

  it('answers 409 ALREADY_RUNNING while a run is in progress', async () => {
    await link(leader.cookie, 1);
    sync.running = true;
    const res = await syncNow(leader.cookie);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ALREADY_RUNNING');
  });

  it('refuses plain members and closed Projects', async () => {
    await link(leader.cookie, 1);
    expect((await syncNow(member.cookie)).status).toBe(403);
    expect((await syncNow(outsider.cookie)).status).toBe(404);
    groups.projects[0].status = 'CLOSED';
    expect((await syncNow(leader.cookie)).status).toBe(409);
  });
});
