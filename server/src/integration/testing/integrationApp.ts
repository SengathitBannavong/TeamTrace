import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { expect } from 'vitest';
import { createApp } from '../../app.js';
import { SESSION_COOKIE } from '../../common/http/AuthMiddleware.js';
import { AnalysisTriggerListener } from '../../modules/analysis/service/AnalysisTriggerListener.js';
import { ContributionAnalysisService } from '../../modules/analysis/service/ContributionAnalysisService.js';
import { FlagReviewService } from '../../modules/analysis/service/FlagReviewService.js';
import { GitDataQuery } from '../../modules/git/service/GitDataQuery.js';
import { GitRepositoryService } from '../../modules/git/service/GitRepositoryService.js';
import { GitSyncService } from '../../modules/git/service/GitSyncService.js';
import { InMemoryGitAccountRepository } from '../../modules/git/testing/fakes.js';
import { HealthService } from '../../modules/health/service/HealthService.js';
import type {
  INotificationRepository,
  Notification,
} from '../../modules/identity/repository/NotificationRepository.js';
import { AuthService, type Role } from '../../modules/identity/service/AuthService.js';
import { NotificationListener } from '../../modules/identity/service/NotificationListener.js';
import { NotificationService } from '../../modules/identity/service/NotificationService.js';
import { JwtTokenService } from '../../modules/identity/service/TokenService.js';
import { UserService } from '../../modules/identity/service/UserService.js';
import { FakeHasher, InMemoryUserRepository } from '../../modules/identity/testing/fakes.js';
import { PeerReviewQuery } from '../../modules/peerreview/service/PeerReviewQuery.js';
import { InMemoryPeerReviewRepository } from '../../modules/peerreview/testing/fakes.js';
import { CoInstructorService } from '../../modules/project/service/co-instructor.service.js';
import { GroupService } from '../../modules/project/service/GroupService.js';
import { ProjectService } from '../../modules/project/service/ProjectService.js';
import {
  InMemoryProjectRepository,
  SequenceJoinCodes,
} from '../../modules/project/testing/fakes.js';
import { InMemoryGroupRepository } from '../../modules/project/testing/groupFakes.js';
import { TaskQuery } from '../../modules/task/service/TaskQuery.js';
import { TaskService } from '../../modules/task/service/TaskService.js';
import { InMemoryTaskRepository } from '../../modules/task/testing/fakes.js';
import { RecordingEvents } from '../../modules/task/testing/taskApp.js';
import { AnomalyDetectionController } from '../../subsystem/anomaly/AnomalyDetectionController.js';
import { AnomalyDetectionSubsystem } from '../../subsystem/anomaly/AnomalyDetectionSubsystem.js';
import { IsolationForestBoundary } from '../../subsystem/anomaly/IsolationForestBoundary.js';
import { FakeGitSource } from '../../subsystem/github/FakeGitSource.js';
import type { GitChanges } from '../../subsystem/github/IGitSource.js';
import { InMemoryAnalysisStore } from './InMemoryAnalysisStore.js';
import { InMemoryGitStore } from './InMemoryGitStore.js';

export const PERIOD = {
  startDate: new Date('2026-09-01T00:00:00Z'),
  endDate: new Date('2026-12-31T00:00:00Z'),
};
// Six weeks into the term: past the 2-week warm-up (BR-19).
export const NOW = new Date('2026-10-12T03:00:00Z');
export const PASSWORD = 'integration-pass';

export type Account = {
  id: string;
  memberId: string;
  name: string;
  email: string;
  githubLogin: string;
  cookie: string;
};

class InMemoryNotificationRepository implements INotificationRepository {
  readonly rows: (Notification & { userId: string })[] = [];

  async createForUsers(userIds: string[], type: string, content: string, link: string) {
    for (const userId of userIds) {
      this.rows.push({
        id: randomUUID(),
        userId,
        type,
        content,
        link,
        isRead: false,
        createdAt: new Date(),
      });
    }
  }

  async listForUser(userId: string, unreadOnly: boolean) {
    return this.rows
      .filter((n) => n.userId === userId && (!unreadOnly || !n.isRead))
      .map(({ userId: _userId, ...n }) => n);
  }

  async countUnread(userId: string) {
    return this.rows.filter((n) => n.userId === userId && !n.isRead).length;
  }

  async markRead(id: string, userId: string) {
    const row = this.rows.find((n) => n.id === id && n.userId === userId);
    if (!row) return null;
    row.isRead = true;
    const { userId: _userId, ...n } = row;
    return n;
  }
}

/** BR-22: records the Free-rider mark the in-memory group repository does not keep. */
class RecordingGroupService extends GroupService {
  readonly freeRiders = new Set<string>();

  override async setFreeRider(memberId: string, value: boolean) {
    if (value) this.freeRiders.add(memberId);
    else this.freeRiders.delete(memberId);
    await super.setFreeRider(memberId, value);
  }
}

/**
 * The composition root of main.ts with in-memory persistence: one Project, one Group
 * (Leader Lan, Minh, Carol), its Instructor, an Instructor of another Project and an outsider.
 * GitHub is mocked at the subsystem boundary by FakeGitSource.
 */
export async function buildIntegrationApp(gitChanges?: GitChanges) {
  const users = new InMemoryUserRepository();
  const hasher = new FakeHasher();
  const tokens = new JwtTokenService('integration-secret-that-is-at-least-32-chars', 8);
  const events = new RecordingEvents();

  const notifications = new InMemoryNotificationRepository();
  new NotificationListener(notifications).subscribe(events);

  const projectRepository = new InMemoryProjectRepository();
  const userService = new UserService(users, hasher);
  const projectService = new ProjectService(
    projectRepository,
    new SequenceJoinCodes(['INTG2026']),
    new CoInstructorService(projectRepository, projectRepository, userService),
    () => NOW,
  );

  const groupRepository = new InMemoryGroupRepository();
  const groups = new RecordingGroupService(groupRepository);
  const groupId = randomUUID();

  const person = (role: Role, name: string, githubLogin: string) => {
    const email = `${githubLogin}@uni.edu`;
    const row = users.seed(email, PASSWORD, role);
    row.id = randomUUID();
    row.name = name;
    return { id: row.id, memberId: randomUUID(), name, email, githubLogin, cookie: '' };
  };
  const instructor = person('INSTRUCTOR', 'Thầy Hùng', 'hung-teacher');
  const otherInstructor = person('INSTRUCTOR', 'Cô Mai', 'mai-teacher');
  const leader = person('STUDENT', 'Lan Leader', 'lan');
  const minh = person('STUDENT', 'Minh Member', 'minh');
  const carol = person('STUDENT', 'Carol Member', 'carol');
  const outsider = person('STUDENT', 'Olga Outsider', 'olga');

  const project = await projectRepository.create({
    name: 'TeamTrace integration',
    term: '20261',
    courseCode: 'IT4490',
    classCode: '000001',
    ...PERIOD,
    minGroupSize: 3,
    maxGroupSize: 5,
    flagThresholdK: 0.5,
    warmUpWeeks: 2,
    weights: { I1: 25, I2: 15, I3: 15, I4: 15, I5: 10, I6: 20 },
    joinCode: 'INTG2026',
    instructorId: instructor.id,
  });
  const projectId = project.id;
  const students = [leader, minh, carol];
  projectRepository.get(projectId).memberIds.push(...students.map((s) => s.id));
  const projectState = groupRepository.addProject(
    projectId,
    students.map((s) => s.id),
    { instructorIds: [instructor.id], period: PERIOD },
  );
  groupRepository.groups.push({ id: groupId, projectId, name: 'Alpha' });
  for (const student of students) {
    groupRepository.members.push({
      groupId,
      userId: student.id,
      isLeader: student === leader,
      active: true,
      status: 'ACTIVE',
      id: student.memberId,
      name: student.name,
    });
  }

  const userName = (userId: string) => users.rows.find((u) => u.id === userId)?.name ?? userId;
  const memberOf = (memberId: string) => {
    const member = groupRepository.members.find((m) => m.id === memberId);
    const group = groupRepository.groups.find((g) => g.id === member?.groupId);
    if (!member || !group) return null;
    return {
      userId: member.userId,
      name: member.name ?? userName(member.userId),
      groupId: group.id,
      groupName: group.name,
      projectId: group.projectId,
      status: member.active ? ('ACTIVE' as const) : ('LEFT' as const),
    };
  };

  const tasks = new InMemoryTaskRepository(
    (memberId) => {
      const m = memberOf(memberId);
      return m ? { memberId, userId: m.userId, name: m.name } : null;
    },
    (id) => groupRepository.groups.find((g) => g.id === id)?.projectId ?? '',
    userName,
  );

  const gitAccounts = new InMemoryGitAccountRepository();
  for (const student of students) {
    await gitAccounts.save(student.id, gitAccounts.rows.length + 1000, student.githubLogin);
  }
  const git = new InMemoryGitStore(
    (id) => {
      const group = groupRepository.groups.find((g) => g.id === id);
      const state = groupRepository.projects.find((p) => p.id === group?.projectId);
      return group && state
        ? { projectId: group.projectId, projectStatus: state.status, ...PERIOD }
        : null;
    },
    (login) => gitAccounts.rows.find((a) => a.githubLogin === login)?.userId ?? null,
  );
  git.leaderUserId = leader.id;
  const repositoryLink = await git.links.replace(groupId, 424242, 'hust-it4490/team-alpha');
  const github = new FakeGitSource(gitChanges);
  github.installed = [{ githubRepoId: 424242, fullName: 'hust-it4490/team-alpha' }];
  const gitSync = new GitSyncService(git, github, events);
  const gitData = new GitDataQuery(git);

  const analysisStore = new InMemoryAnalysisStore(memberOf, userName);
  const analysis = new ContributionAnalysisService(
    analysisStore,
    groups,
    projectService,
    new TaskQuery(tasks),
    gitData,
    new PeerReviewQuery(new InMemoryPeerReviewRepository()),
    new AnomalyDetectionSubsystem(new AnomalyDetectionController(new IsolationForestBoundary())),
    events,
    () => NOW,
  );
  new AnalysisTriggerListener(analysis).subscribe(events);
  const flags = new FlagReviewService(analysisStore, groups, events);

  const app = createApp({
    health: new HealthService({ databaseUp: async () => true }),
    auth: new AuthService(users, hasher, tokens),
    users: userService,
    groupManagement: groups,
    projects: projectService,
    git: new GitRepositoryService(git.links, groups, github, gitSync, gitData, {
      findByUser: async () => null,
    }),
    tasks: new TaskService(tasks, groups, events, () => NOW),
    notifications: new NotificationService(notifications),
    analysis,
    flags,
  });

  // Every session comes from the real login endpoint, so authentication is part of each flow.
  const accounts = [instructor, otherInstructor, leader, minh, carol, outsider];
  for (const account of accounts) {
    const res = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: account.email, password: PASSWORD });
    expect(res.status).toBe(200);
    const cookie = ([] as string[])
      .concat(res.headers['set-cookie'] ?? [])
      .find((c) => c.startsWith(`${SESSION_COOKIE}=`));
    account.cookie = cookie!.split(';')[0];
  }

  return {
    app,
    events,
    notifications,
    projectState,
    groups,
    tasks,
    git,
    github,
    repositoryLink,
    analysisStore,
    projectId,
    groupId,
    instructor,
    otherInstructor,
    leader,
    minh,
    carol,
    outsider,
  };
}

export type IntegrationApp = Awaited<ReturnType<typeof buildIntegrationApp>>;

/** Waits for work the services start without awaiting (sync, analysis, event listeners). */
export async function eventually(check: () => unknown) {
  await expect.poll(check, { timeout: 3000, interval: 10 }).toBeTruthy();
  await new Promise((resolve) => setTimeout(resolve, 0));
}
