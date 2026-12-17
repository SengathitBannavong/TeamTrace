import cookieParser from 'cookie-parser';
import express from 'express';
import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { EventBus } from '../../common/event/EventBus.js';
import { InstructorFeedbackSentEvent } from '../../common/event/InstructorFeedbackSentEvent.js';
import { SESSION_COOKIE } from '../../common/http/AuthMiddleware.js';
import { AppError, errorHandler } from '../../common/http/errors.js';
import type { IAuthService, User } from '../identity/service/AuthService.js';
import { NotificationListener } from '../identity/service/NotificationListener.js';
import type { INotificationRepository } from '../identity/repository/NotificationRepository.js';
import { GroupService } from '../project/service/GroupService.js';
import { InMemoryGroupRepository } from '../project/testing/groupFakes.js';
import { feedbackRouter } from './controller/FeedbackController.js';
import type { InstructorFeedback } from './domain/InstructorFeedback.js';
import type {
  IFeedbackRepository,
  NewInstructorFeedback,
} from './repository/FeedbackRepository.js';
import { FeedbackService, type IFeedbackService } from './service/FeedbackService.js';

class InMemoryFeedbackRepository implements IFeedbackRepository {
  readonly rows: InstructorFeedback[] = [];

  constructor(
    private readonly groups: InMemoryGroupRepository,
    private readonly names: Record<string, string>,
  ) {}

  async create(input: NewInstructorFeedback): Promise<InstructorFeedback> {
    const group = this.groups.groups.find((item) => item.id === input.groupId)!;
    const row: InstructorFeedback = {
      id: `feedback-${this.rows.length + 1}`,
      groupId: input.groupId,
      groupName: group.name,
      studentId: input.studentId,
      studentName: input.studentId ? this.names[input.studentId] : null,
      instructorId: input.instructorId,
      instructorName: this.names[input.instructorId],
      content: input.content,
      createdAt: new Date('2026-12-01T10:00:00Z'),
    };
    this.rows.push(row);
    return row;
  }

  async listForGroup(groupId: string, studentId: string | null): Promise<InstructorFeedback[]> {
    return this.rows.filter(
      (row) =>
        row.groupId === groupId &&
        (studentId === null || row.studentId === null || row.studentId === studentId),
    );
  }

  async listForGroups(groupIds: string[], studentId: string): Promise<InstructorFeedback[]> {
    return this.rows.filter(
      (row) =>
        groupIds.includes(row.groupId) && (row.studentId === null || row.studentId === studentId),
    );
  }
}

class RecordingNotifications implements INotificationRepository {
  readonly sent: { userIds: string[]; type: string; content: string; link: string }[] = [];

  async createForUsers(
    userIds: string[],
    type: string,
    content: string,
    link: string,
  ): Promise<void> {
    this.sent.push({ userIds, type, content, link });
  }
  async listForUser(): Promise<never[]> {
    return [];
  }
  async countUnread(): Promise<number> {
    return 0;
  }
  async markRead(): Promise<null> {
    return null;
  }
}

function setup() {
  const projectId = '00000000-0000-4000-8000-000000000001';
  const groupId = '00000000-0000-4000-8000-000000000002';
  const leaderId = '00000000-0000-4000-8000-000000000003';
  const memberId = '00000000-0000-4000-8000-000000000004';
  const outsideId = '00000000-0000-4000-8000-000000000005';
  const instructorId = '00000000-0000-4000-8000-000000000006';
  const coInstructorId = '00000000-0000-4000-8000-000000000007';
  const otherInstructorId = '00000000-0000-4000-8000-000000000008';
  const names: Record<string, string> = {
    [leaderId]: 'Leader',
    [memberId]: 'Member',
    [outsideId]: 'Outside',
    [instructorId]: 'Instructor',
    [coInstructorId]: 'Co-instructor',
  };
  const groupRepo = new InMemoryGroupRepository();
  groupRepo.addProject(projectId, [leaderId, memberId, outsideId], {
    instructorIds: [instructorId, coInstructorId],
  });
  groupRepo.groups.push({ id: groupId, projectId, name: 'Alpha' });
  groupRepo.groups.push({
    id: '00000000-0000-4000-8000-000000000009',
    projectId,
    name: 'Beta',
  });
  groupRepo.members.push(
    { groupId, userId: leaderId, name: names[leaderId], isLeader: true, active: true },
    { groupId, userId: memberId, name: names[memberId], isLeader: false, active: true },
    {
      groupId: '00000000-0000-4000-8000-000000000009',
      userId: outsideId,
      name: names[outsideId],
      isLeader: false,
      active: true,
    },
  );
  const groups = new GroupService(groupRepo);
  const repository = new InMemoryFeedbackRepository(groupRepo, names);
  const events = new EventBus();
  const sentEvents: InstructorFeedbackSentEvent[] = [];
  events.subscribeAsync<InstructorFeedbackSentEvent>('instructor.feedback.sent', async (event) => {
    sentEvents.push(event);
  });
  const notifications = new RecordingNotifications();
  new NotificationListener(notifications).subscribe(events);
  const service = new FeedbackService(repository, groups, events);
  return {
    service,
    groupRepo,
    repository,
    sentEvents,
    notifications,
    projectId,
    groupId,
    leaderId,
    memberId,
    outsideId,
    instructorId,
    coInstructorId,
    otherInstructorId,
  };
}

function appForFeedback(service: IFeedbackService, accounts: User[]) {
  const byToken = new Map(accounts.map((account) => [account.id, account]));
  const auth: Pick<IAuthService, 'verifyToken'> = {
    async verifyToken(token) {
      const account = byToken.get(token);
      if (!account) throw new AppError('UNAUTHENTICATED', 'Not signed in');
      return account;
    },
  };
  const app = express();
  app.use(express.json());
  app.use(cookieParser());
  app.use('/api/v1', feedbackRouter(service, auth));
  app.use(errorHandler);
  return app;
}

describe('Instructor feedback', () => {
  it('lets project Instructors send and notifies the intended audience', async () => {
    const setupResult = setup();
    const {
      service,
      sentEvents,
      notifications,
      groupId,
      instructorId,
      coInstructorId,
      leaderId,
      memberId,
    } = setupResult;

    await service.send(instructorId, groupId, 'Share the work across the Group.');
    await service.send(coInstructorId, groupId, 'Please review your own milestones.', memberId);

    expect(notifications.sent.map(({ userIds }) => userIds)).toEqual([
      [leaderId, memberId],
      [memberId],
    ]);
    expect(
      sentEvents.map(({ feedbackId, groupId: eventGroupId, recipientUserIds }) => ({
        feedbackId,
        groupId: eventGroupId,
        recipientUserIds,
      })),
    ).toEqual([
      { feedbackId: 'feedback-1', groupId, recipientUserIds: [leaderId, memberId] },
      { feedbackId: 'feedback-2', groupId, recipientUserIds: [memberId] },
    ]);
    expect(notifications.sent).toEqual([
      {
        userIds: [leaderId, memberId],
        type: 'INSTRUCTOR_FEEDBACK',
        content: 'Bạn có nhận xét mới từ giảng viên.',
        link: '/student/feedback',
      },
      {
        userIds: [memberId],
        type: 'INSTRUCTOR_FEEDBACK',
        content: 'Bạn có nhận xét mới từ giảng viên.',
        link: '/student/feedback',
      },
    ]);
    await expect(
      service.send(memberId, groupId, 'Student cannot send feedback'),
    ).rejects.toMatchObject<Partial<AppError>>({ code: 'FORBIDDEN' });
    await expect(
      service.send('unrelated-instructor', groupId, 'Not assigned'),
    ).rejects.toMatchObject<Partial<AppError>>({ code: 'NOT_FOUND' });
  });

  it('shows Group feedback to its members and Instructors, not Students outside the Group', async () => {
    const { service, groupId, instructorId, leaderId, memberId, outsideId } = setup();
    await service.send(instructorId, groupId, 'Work together on the next milestone.');

    expect(await service.listForGroup(groupId, leaderId)).toHaveLength(1);
    expect(await service.listForGroup(groupId, memberId)).toHaveLength(1);
    expect(await service.listForGroup(groupId, instructorId)).toHaveLength(1);
    await expect(service.listForGroup(groupId, outsideId)).rejects.toMatchObject<Partial<AppError>>(
      { code: 'NOT_FOUND' },
    );
    expect(await service.listMine(outsideId)).toHaveLength(0);
  });

  it('shows Student-targeted feedback only to that Student and the Project Instructor', async () => {
    const { service, groupId, instructorId, leaderId, memberId } = setup();
    await service.send(instructorId, groupId, 'Please add more detail to your updates.', memberId);

    const visibleToTarget = await service.listForGroup(groupId, memberId);
    expect(visibleToTarget.map((item) => item.content)).toEqual([
      'Please add more detail to your updates.',
    ]);
    expect(await service.listForGroup(groupId, leaderId)).toEqual([]);
    expect(await service.listForGroup(groupId, instructorId)).toHaveLength(1);
    expect(await service.listMine(leaderId)).toEqual([]);
    expect((await service.listMine(memberId)).map((item) => item.studentId)).toEqual([memberId]);
  });

  it('rejects empty feedback and targets outside the selected Group', async () => {
    const { service, groupId, instructorId, outsideId } = setup();

    await expect(service.send(instructorId, groupId, '   ')).rejects.toMatchObject<
      Partial<AppError>
    >({ code: 'VALIDATION_ERROR' });
    await expect(
      service.send(instructorId, groupId, 'Target not in this Group', outsideId),
    ).rejects.toMatchObject<Partial<AppError>>({ code: 'VALIDATION_ERROR' });
  });

  it('rejects feedback to a closed Project and still saves feedback when a notification fails', async () => {
    const { service, groupRepo, projectId, groupId, instructorId } = setup();
    groupRepo.projects.find((project) => project.id === projectId)!.status = 'CLOSED';
    await expect(service.send(instructorId, groupId, 'Late feedback')).rejects.toMatchObject<
      Partial<AppError>
    >({ code: 'CONFLICT', details: { reason: 'PROJECT_CLOSED' } });

    const open = setup();
    const events = new EventBus();
    events.subscribeAsync<InstructorFeedbackSentEvent>('instructor.feedback.sent', async () => {
      throw new Error('notification insert failed');
    });
    const failing = new FeedbackService(open.repository, new GroupService(open.groupRepo), events);
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(
      failing.send(open.instructorId, open.groupId, 'Saved anyway'),
    ).resolves.toMatchObject({
      content: 'Saved anyway',
    });
    expect(open.repository.rows).toHaveLength(1);
    expect(error).toHaveBeenCalled();
    error.mockRestore();
  });

  it('serves the documented request and response statuses and enforces the role at HTTP level', async () => {
    const {
      service,
      groupId,
      projectId,
      instructorId,
      coInstructorId,
      otherInstructorId,
      leaderId,
      memberId,
      outsideId,
    } = setup();
    const account = (id: string, role: User['role']): User => ({
      id,
      name: id,
      email: `${id}@teamtrace.test`,
      role,
    });
    const app = appForFeedback(service, [
      account(instructorId, 'INSTRUCTOR'),
      account(coInstructorId, 'INSTRUCTOR'),
      account(otherInstructorId, 'INSTRUCTOR'),
      account(leaderId, 'STUDENT'),
      account(memberId, 'STUDENT'),
      account(outsideId, 'STUDENT'),
    ]);

    const recipients = await request(app)
      .get(`/api/v1/projects/${projectId}/feedback/recipients`)
      .set('Cookie', `${SESSION_COOKIE}=${instructorId}`);
    expect(recipients.status).toBe(200);
    expect(recipients.body.groups[0].students).toHaveLength(2);

    const forbiddenProject = await request(app)
      .get(`/api/v1/projects/${projectId}/feedback/recipients`)
      .set('Cookie', `${SESSION_COOKIE}=${otherInstructorId}`);
    expect(forbiddenProject.status).toBe(403);

    const created = await request(app)
      .post(`/api/v1/groups/${groupId}/feedback`)
      .set('Cookie', `${SESSION_COOKIE}=${coInstructorId}`)
      .send({ content: 'Please coordinate the next milestone.', studentId: memberId });
    expect(created.status).toBe(201);
    expect(created.body.feedback).toMatchObject({
      groupId,
      studentId: memberId,
      content: 'Please coordinate the next milestone.',
    });

    const forbidden = await request(app)
      .post(`/api/v1/groups/${groupId}/feedback`)
      .set('Cookie', `${SESSION_COOKIE}=${memberId}`)
      .send({ content: 'Students cannot send Instructor feedback.' });
    expect(forbidden.status).toBe(403);

    const empty = await request(app)
      .post(`/api/v1/groups/${groupId}/feedback`)
      .set('Cookie', `${SESSION_COOKIE}=${instructorId}`)
      .send({ content: '   ' });
    expect(empty.status).toBe(400);

    const wrongGroupStudent = await request(app)
      .post(`/api/v1/groups/${groupId}/feedback`)
      .set('Cookie', `${SESSION_COOKIE}=${instructorId}`)
      .send({ content: 'This target is in another Group.', studentId: outsideId });
    expect(wrongGroupStudent.status).toBe(400);

    const visibleToTarget = await request(app)
      .get(`/api/v1/groups/${groupId}/feedback`)
      .set('Cookie', `${SESSION_COOKIE}=${memberId}`);
    expect(visibleToTarget.status).toBe(200);
    expect(visibleToTarget.body.feedback).toHaveLength(1);

    const hiddenFromGroupMate = await request(app)
      .get(`/api/v1/groups/${groupId}/feedback`)
      .set('Cookie', `${SESSION_COOKIE}=${leaderId}`);
    expect(hiddenFromGroupMate.status).toBe(200);
    expect(hiddenFromGroupMate.body.feedback).toEqual([]);

    const hiddenFromOtherGroup = await request(app)
      .get(`/api/v1/groups/${groupId}/feedback`)
      .set('Cookie', `${SESSION_COOKIE}=${outsideId}`);
    expect(hiddenFromOtherGroup.status).toBe(404);
  });
});
