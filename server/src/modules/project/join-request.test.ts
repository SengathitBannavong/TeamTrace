import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import type { DomainEvent } from '../../common/event/DomainEvent.js';
import { JoinRequestCreatedEvent } from '../../common/event/JoinRequestCreatedEvent.js';
import { JoinRequestDecidedEvent } from '../../common/event/JoinRequestDecidedEvent.js';
import type { IAuthService } from '../identity/service/AuthService.js';
import { createApp } from '../../app.js';
import { HealthService } from '../health/service/HealthService.js';
import { AlreadyInGroupError } from './domain/Group.js';
import type { GroupContextForJoin, JoinRequestRecord } from './domain/JoinRequest.js';
import { GroupJoinService } from './service/GroupJoinService.js';
import type { IJoinRequestRepository } from './repository/JoinRequestRepository.js';
import type { IGroupJoinService } from './service/GroupJoinService.js';
import type { IUserService } from '../identity/service/UserService.js';

const GROUP_ID = '11111111-1111-4111-8111-111111111111';
const LEADER_ID = '22222222-2222-4222-8222-222222222222';
const STUDENT_ID = '33333333-3333-4333-8333-333333333333';
const REQUEST_ID = '44444444-4444-4444-8444-444444444444';

class FakeJoinRequestRepository implements IJoinRequestRepository {
  context: GroupContextForJoin = {
    groupId: GROUP_ID,
    groupName: 'Nhóm 6',
    leaderUserId: LEADER_ID,
    projectId: '55555555-5555-4555-8555-555555555555',
    projectStatus: 'ACTIVE',
    groupingLocked: false,
    maxGroupSize: 5,
    activeMemberCount: 1,
    isActiveProjectMember: true,
    isActiveGroupMember: false,
    isActiveInProjectGroup: false,
    isGroupLeader: false,
  };
  readonly requests: JoinRequestRecord[] = [];

  async getGroupContext(groupId: string, actorUserId: string): Promise<GroupContextForJoin | null> {
    if (groupId !== GROUP_ID) return null;
    return {
      ...this.context,
      isGroupLeader: actorUserId === LEADER_ID,
      isActiveGroupMember: actorUserId === LEADER_ID,
      isActiveInProjectGroup: actorUserId === LEADER_ID || this.context.isActiveInProjectGroup,
    };
  }

  async findPendingByGroupAndUser(groupId: string, userId: string) {
    return (
      this.requests.find(
        (item) => item.groupId === groupId && item.userId === userId && item.status === 'PENDING',
      ) ?? null
    );
  }

  async createPending(groupId: string, userId: string) {
    const item: JoinRequestRecord = {
      id: REQUEST_ID,
      groupId,
      userId,
      status: 'PENDING',
      decidedBy: null,
      decidedAt: null,
      createdAt: new Date('2026-12-10T00:00:00.000Z'),
    };
    this.requests.push(item);
    return { ...item, userName: 'Student' };
  }

  async listByGroup(groupId: string) {
    return this.requests
      .filter((item) => item.groupId === groupId)
      .map((item) => ({ ...item, userName: 'Student' }));
  }

  async findById(requestId: string) {
    return this.requests.find((item) => item.id === requestId) ?? null;
  }

  async cancelPending(requestId: string) {
    const item = this.requests.find((candidate) => candidate.id === requestId)!;
    item.status = 'CANCELLED';
    return item;
  }

  async approveRequest(requestId: string, _groupId: string, _userId: string, decidedBy: string) {
    const item = this.requests.find((candidate) => candidate.id === requestId)!;
    item.status = 'APPROVED';
    item.decidedBy = decidedBy;
    item.decidedAt = new Date('2026-12-10T00:00:00.000Z');
    return item;
  }

  async rejectRequest(requestId: string, decidedBy: string) {
    const item = this.requests.find((candidate) => candidate.id === requestId)!;
    item.status = 'REJECTED';
    item.decidedBy = decidedBy;
    item.decidedAt = new Date('2026-12-10T00:00:00.000Z');
    return item;
  }
}

const auth = {
  verifyToken: async (token: string) => {
    if (token === 'leader-session') {
      return {
        id: LEADER_ID,
        name: 'Leader',
        email: 'leader@example.test',
        role: 'STUDENT' as const,
      };
    }
    if (token === 'student-session') {
      return {
        id: STUDENT_ID,
        name: 'Student',
        email: 'student@example.test',
        role: 'STUDENT' as const,
      };
    }
    if (token === 'instructor-session') {
      return {
        id: '66666666-6666-4666-8666-666666666666',
        name: 'Instructor',
        email: 'instructor@example.test',
        role: 'INSTRUCTOR' as const,
      };
    }
    throw new Error('Invalid test token');
  },
} as IAuthService;

const appFor = (groupJoin: IGroupJoinService) =>
  createApp({
    health: new HealthService({ databaseUp: async () => true }),
    auth,
    users: {} as IUserService,
    groupJoin,
  });

describe('Group join requests', () => {
  let repo: FakeJoinRequestRepository;
  let service: GroupJoinService;
  let app: ReturnType<typeof appFor>;
  let published: DomainEvent[];

  beforeEach(() => {
    repo = new FakeJoinRequestRepository();
    published = [];
    service = new GroupJoinService(repo, {
      publishAsync: async (event) => {
        published.push(event);
      },
    });
    app = appFor(service);
  });

  it('creates a pending request for a signed-in Student', async () => {
    const res = await request(app)
      .post(`/api/v1/groups/${GROUP_ID}/join-requests`)
      .set('Cookie', 'teamtrace_session=student-session');

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({
      id: REQUEST_ID,
      groupId: GROUP_ID,
      userId: STUDENT_ID,
      status: 'PENDING',
    });
  });

  it('requires a session and Student role to request to join', async () => {
    const signedOut = await request(app).post(`/api/v1/groups/${GROUP_ID}/join-requests`);
    const instructor = await request(app)
      .post(`/api/v1/groups/${GROUP_ID}/join-requests`)
      .set('Cookie', 'teamtrace_session=instructor-session');

    expect(signedOut.status).toBe(401);
    expect(instructor.status).toBe(403);
    expect(repo.requests).toHaveLength(0);
  });

  it('validates group IDs before calling the service', async () => {
    const res = await request(app)
      .post('/api/v1/groups/not-a-uuid/join-requests')
      .set('Cookie', 'teamtrace_session=student-session');

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(repo.requests).toHaveLength(0);
  });

  it('rejects requests when the group is full', async () => {
    repo.context.activeMemberCount = repo.context.maxGroupSize;

    await expect(service.requestJoin(GROUP_ID, STUDENT_ID)).rejects.toMatchObject({
      code: 'CONFLICT',
      details: { reason: 'GROUP_FULL' },
    });
    expect(repo.requests).toHaveLength(0);
  });

  it('accepts a request when the Group is one member below its maximum size', async () => {
    repo.context.activeMemberCount = repo.context.maxGroupSize - 1;

    const joinRequest = await service.requestJoin(GROUP_ID, STUDENT_ID);

    expect(joinRequest.status).toBe('PENDING');
    expect(published).toEqual([
      new JoinRequestCreatedEvent(repo.context.projectId, 'Nhóm 6', 'Student', LEADER_ID),
    ]);
    expect(repo.requests).toHaveLength(1);
  });

  it('rejects join requests and approvals after grouping is locked', async () => {
    repo.context.groupingLocked = true;

    await expect(service.requestJoin(GROUP_ID, STUDENT_ID)).rejects.toMatchObject({
      code: 'CONFLICT',
      details: { reason: 'GROUPING_LOCKED' },
    });

    await repo.createPending(GROUP_ID, STUDENT_ID);
    await expect(service.approveJoinRequest(REQUEST_ID, LEADER_ID)).rejects.toMatchObject({
      code: 'CONFLICT',
      details: { reason: 'GROUPING_LOCKED' },
    });
  });

  it('prevents a Student already in another Group in the Project from requesting', async () => {
    repo.context.isActiveInProjectGroup = true;

    await expect(service.requestJoin(GROUP_ID, STUDENT_ID)).rejects.toMatchObject({
      code: 'CONFLICT',
      details: { reason: 'ALREADY_IN_GROUP' },
    });
  });

  it('refuses the approval when the Student got another Group in the meantime', async () => {
    await repo.createPending(GROUP_ID, STUDENT_ID);
    repo.approveRequest = () => Promise.reject(new AlreadyInGroupError());

    await expect(service.approveJoinRequest(REQUEST_ID, LEADER_ID)).rejects.toMatchObject({
      code: 'CONFLICT',
      details: { reason: 'ALREADY_IN_GROUP' },
    });
    expect(published).toEqual([]);
  });

  it('lets the Group Leader approve a pending request', async () => {
    await repo.createPending(GROUP_ID, STUDENT_ID);

    const approved = await service.approveJoinRequest(REQUEST_ID, LEADER_ID);

    expect(approved).toMatchObject({ status: 'APPROVED', decidedBy: LEADER_ID });
    expect(published).toEqual([
      new JoinRequestDecidedEvent(repo.context.projectId, 'Nhóm 6', STUDENT_ID, 'APPROVED'),
    ]);
  });

  it('tells the Student when the Group Leader rejects (US-11)', async () => {
    await repo.createPending(GROUP_ID, STUDENT_ID);

    await service.rejectJoinRequest(REQUEST_ID, LEADER_ID);

    expect(published).toEqual([
      new JoinRequestDecidedEvent(repo.context.projectId, 'Nhóm 6', STUDENT_ID, 'REJECTED'),
    ]);
  });

  it('gives the Group Leader the name of the Student asking to join', async () => {
    await repo.createPending(GROUP_ID, STUDENT_ID);

    const res = await request(app)
      .get(`/api/v1/groups/${GROUP_ID}/join-requests`)
      .set('Cookie', 'teamtrace_session=leader-session');

    expect(res.body.items).toMatchObject([{ userId: STUDENT_ID, userName: 'Student' }]);
  });

  it('does not expose join requests to a non-leader', async () => {
    const res = await request(app)
      .get(`/api/v1/groups/${GROUP_ID}/join-requests`)
      .set('Cookie', 'teamtrace_session=student-session');

    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });
});
