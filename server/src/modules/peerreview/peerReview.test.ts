import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import { EventBus } from '../../common/event/EventBus.js';
import type { PeerReviewDeadlineEvent } from '../../common/event/PeerReviewDeadlineEvent.js';
import { SESSION_COOKIE } from '../../common/http/AuthMiddleware.js';
import { HealthService } from '../health/service/HealthService.js';
import { AuthService, type Role } from '../identity/service/AuthService.js';
import { JwtTokenService } from '../identity/service/TokenService.js';
import { UserService } from '../identity/service/UserService.js';
import { FakeHasher, InMemoryUserRepository } from '../identity/testing/fakes.js';
import { buildProgress } from './domain/PeerReview.js';
import { PeerReviewService } from './service/PeerReviewService.js';
import { InMemoryPeerReviewRepository } from './testing/fakes.js';

const NOW = new Date('2026-10-12T03:00:00Z');

let users: InMemoryUserRepository;
let tokens: JwtTokenService;
let reviews: InMemoryPeerReviewRepository;
let app: ReturnType<typeof createApp>;
let projectId: string;
let instructorId: string;
let instructorCookie: string;
let reviewerId: string;
let reviewerMemberId: string;
let reviewerCookie: string;
let memberId: string;
let memberMemberId: string;
let outsiderId: string;
let roundId: string;
let told: PeerReviewDeadlineEvent[];

function signedIn(role: Role) {
  const account = users.seed(`${randomUUID()}@uni.edu`, 'secret-pass', role);
  account.id = randomUUID();
  return {
    id: account.id,
    cookie: `${SESSION_COOKIE}=${tokens.issue(account.id).token}`,
  };
}

beforeEach(() => {
  users = new InMemoryUserRepository();
  tokens = new JwtTokenService('test-secret-that-is-at-least-32-characters', 8);
  reviews = new InMemoryPeerReviewRepository();
  const hasher = new FakeHasher();
  told = [];
  const events = new EventBus();
  events.subscribe<PeerReviewDeadlineEvent>('peer-review.deadline', (event) => {
    told.push(event);
  });
  app = createApp({
    health: new HealthService({ databaseUp: async () => true }),
    auth: new AuthService(users, hasher, tokens),
    users: new UserService(users, hasher),
    peerReview: new PeerReviewService(reviews, events, () => NOW),
  });

  projectId = randomUUID();
  const instructor = signedIn('INSTRUCTOR');
  const reviewer = signedIn('STUDENT');
  const member = signedIn('STUDENT');
  const outsider = signedIn('STUDENT');
  instructorId = instructor.id;
  instructorCookie = instructor.cookie;
  reviewerId = reviewer.id;
  reviewerCookie = reviewer.cookie;
  memberId = member.id;
  outsiderId = outsider.id;
  reviewerMemberId = randomUUID();
  memberMemberId = randomUUID();

  reviews.projects.set(projectId, {
    projectStatus: 'ACTIVE',
    isProjectInstructor: true,
    isProjectMember: true,
    memberIds: [instructorId, reviewerId, memberId],
    instructorUserIds: [instructorId],
  });
  roundId = randomUUID();
  reviews.rounds.push({
    id: roundId,
    projectId,
    openedAt: NOW,
    closesAt: new Date('2026-10-20T00:00:00Z'),
    closedAt: null,
  });
  reviews.roundContexts.set(roundId, {
    round: reviews.rounds[0],
    projectStatus: 'ACTIVE',
    projectMemberIds: [instructorId, reviewerId, memberId],
    reviewerMember: { memberId: reviewerMemberId, userId: reviewerId, name: 'Reviewer' },
    groupMembers: [
      { memberId: reviewerMemberId, userId: reviewerId, name: 'Reviewer' },
      { memberId: memberMemberId, userId: memberId, name: 'Member' },
    ],
    isProjectInstructor: true,
    authorizedUserIds: [instructorId, reviewerId, memberId],
  });
});

const openRound = (cookie: string, closesAt = '2026-10-20T00:00:00Z') =>
  request(app)
    .post(`/api/v1/projects/${projectId}/peer-review-rounds`)
    .set('Cookie', cookie)
    .send({ closesAt });

const saveDraft = (cookie: string, ratings: unknown, id = roundId) =>
  request(app)
    .put(`/api/v1/peer-review-rounds/${id}/my-submission`)
    .set('Cookie', cookie)
    .send({ ratings });

const submit = (cookie: string, id = roundId) =>
  request(app).post(`/api/v1/peer-review-rounds/${id}/my-submission/submit`).set('Cookie', cookie);

describe('Peer Review rounds (US-44)', () => {
  it('lets an assigned Instructor open and list rounds', async () => {
    reviews.rounds[0].closedAt = NOW;
    const opened = await openRound(instructorCookie, '2026-11-01T00:00:00Z');
    expect(opened.status).toBe(201);
    expect(opened.body.round.projectId).toBe(projectId);

    const list = await request(app)
      .get(`/api/v1/projects/${projectId}/peer-review-rounds`)
      .set('Cookie', cookieFor(reviewerId));
    expect(list.status).toBe(200);
  });

  it('rejects a non-Instructor opening a round', async () => {
    const res = await openRound(reviewerCookie);
    expect(res.status).toBe(403);
  });

  it('rejects a closed Project', async () => {
    reviews.projects.get(projectId)!.projectStatus = 'CLOSED';
    const res = await openRound(instructorCookie);
    expect(res.status).toBe(409);
    expect(res.body.error.details.reason).toBe('PROJECT_CLOSED');
  });

  it('rejects past closing deadlines and duplicate open rounds', async () => {
    const past = await openRound(instructorCookie, '2026-10-01T00:00:00Z');
    expect(past.status).toBe(400);
    expect(past.body.error.code).toBe('VALIDATION_ERROR');

    const duplicate = await openRound(instructorCookie);
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.details.reason).toBe('ROUND_ALREADY_OPEN');
  });

  it('tells every active Group member when a round opens, and nobody when it is refused', async () => {
    expect((await openRound(instructorCookie)).status).toBe(409);
    expect(told).toEqual([]);

    reviews.rounds[0].closedAt = NOW;
    await openRound(instructorCookie, '2026-11-01T00:00:00Z');
    expect(told).toMatchObject([
      { change: 'OPENED', projectName: 'Project A', studentUserIds: [reviewerId, memberId] },
    ]);
  });

  it('tells only those who have not submitted when the deadline really moves', async () => {
    await saveDraft(reviewerCookie, [
      { rateeMemberId: memberMemberId, score: 4, comment: 'Đóng góp tốt' },
    ]);
    await submit(reviewerCookie);
    const extend = (closesAt: string) =>
      request(app)
        .patch(`/api/v1/peer-review-rounds/${roundId}`)
        .set('Cookie', instructorCookie)
        .send({ closesAt });
    await extend('2026-10-20T00:00:00Z');
    expect(told).toEqual([]);
    await extend('2026-11-01T00:00:00Z');
    expect(told).toMatchObject([{ change: 'MOVED', studentUserIds: [memberId] }]);
  });

  it('extends and closes an open round', async () => {
    const extended = await request(app)
      .patch(`/api/v1/peer-review-rounds/${roundId}`)
      .set('Cookie', instructorCookie)
      .send({ closesAt: '2026-11-01T00:00:00Z' });
    expect(extended.status).toBe(200);

    const closed = await request(app)
      .post(`/api/v1/peer-review-rounds/${roundId}/close`)
      .set('Cookie', instructorCookie);
    expect(closed.status).toBe(200);
    expect(closed.body.round.closedAt).not.toBeNull();
  });
});

describe('Student Peer Review submission (US-44)', () => {
  it('saves a valid draft and submits when all Group members are rated', async () => {
    const draft = await saveDraft(reviewerCookie, [
      { rateeMemberId: memberMemberId, score: 4, comment: '  Đóng góp tốt  ' },
    ]);
    expect(draft.status).toBe(200);
    expect(draft.body.submission.status).toBe('DRAFT');

    const submitted = await submit(reviewerCookie);
    expect(submitted.status).toBe(200);
    expect(submitted.body.submission.status).toBe('SUBMITTED');
  });

  it('allows a submitted Student to reopen and update before the round closes', async () => {
    await saveDraft(reviewerCookie, [
      { rateeMemberId: memberMemberId, score: 3, comment: 'Làm việc ổn' },
    ]);
    await submit(reviewerCookie);

    const updated = await saveDraft(reviewerCookie, [
      { rateeMemberId: memberMemberId, score: 5, comment: 'Cập nhật đánh giá' },
    ]);
    expect(updated.status).toBe(200);
    expect(updated.body.submission.status).toBe('DRAFT');
  });

  it.each([
    ['minimum score and comment length', 1, 'x'],
    ['maximum score and comment length', 5, 'x'.repeat(1000)],
  ])('accepts %s', async (_case, score, comment) => {
    const res = await saveDraft(reviewerCookie, [
      { rateeMemberId: memberMemberId, score, comment },
    ]);

    expect(res.status).toBe(200);
    expect(res.body.submission.ratings).toEqual([
      { rateeMemberId: memberMemberId, score, comment },
    ]);
  });

  it('rejects self-review, duplicate rating, and invalid scores/comments', async () => {
    const self = await saveDraft(reviewerCookie, [
      { rateeMemberId: reviewerMemberId, score: 5, comment: 'Tự đánh giá' },
    ]);
    expect(self.status).toBe(400);

    const duplicate = await saveDraft(reviewerCookie, [
      { rateeMemberId: memberMemberId, score: 4, comment: 'Tốt' },
      { rateeMemberId: memberMemberId, score: 5, comment: 'Rất tốt' },
    ]);
    expect(duplicate.status).toBe(400);

    const invalid = await saveDraft(reviewerCookie, [
      { rateeMemberId: memberMemberId, score: 6, comment: '' },
    ]);
    expect(invalid.status).toBe(400);
  });

  it('rejects a Peer Review comment longer than 1000 characters', async () => {
    const res = await saveDraft(reviewerCookie, [
      { rateeMemberId: memberMemberId, score: 4, comment: 'x'.repeat(1001) },
    ]);

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('rejects incomplete submissions', async () => {
    const res = await submit(reviewerCookie);
    expect(res.status).toBe(400);
    expect(res.body.error.details.fields[0].message).toBe('Ratings are incomplete');
  });

  it('rejects cross-group/cross-project and non-member access', async () => {
    const mine = await request(app)
      .get(`/api/v1/peer-review-rounds/${roundId}/my-submission`)
      .set('Cookie', cookieFor(outsiderId));
    expect(mine.status).toBe(403);

    const unknown = await request(app)
      .get('/api/v1/peer-review-rounds/not-a-uuid/my-submission')
      .set('Cookie', reviewerCookie);
    expect(unknown.status).toBe(400);
  });

  it('blocks saving or submitting after close or deadline', async () => {
    reviews.rounds[0].closedAt = NOW;
    const closed = await saveDraft(reviewerCookie, []);
    expect(closed.status).toBe(409);
    expect(closed.body.error.details.reason).toBe('PEER_REVIEW_CLOSED');

    reviews.rounds[0].closedAt = null;
    reviews.rounds[0].closesAt = new Date('2026-10-11T00:00:00Z');
    const expired = await submit(reviewerCookie);
    expect(expired.status).toBe(409);
    expect(expired.body.error.details.reason).toBe('PEER_REVIEW_CLOSED');
  });

  it('requires authentication', async () => {
    const res = await request(app).get(`/api/v1/peer-review-rounds/${roundId}/my-submission`);
    expect(res.status).toBe(401);
  });
});

function cookieFor(userId: string) {
  return `${SESSION_COOKIE}=${tokens.issue(userId).token}`;
}

describe('own Peer Review average (BR-14)', () => {
  const rate = (score: number) =>
    reviews.submissions.push({
      id: randomUUID(),
      roundId,
      reviewerMemberId: randomUUID(),
      status: 'SUBMITTED',
      submittedAt: NOW,
      ratings: [{ rateeMemberId: memberMemberId, score, comment: 'ok' }],
    });
  const results = (userId: string) =>
    request(app)
      .get(`/api/v1/projects/${projectId}/my-peer-review-results`)
      .set('Cookie', cookieFor(userId));

  it('shows only the average, for closed rounds with at least 2 ratings', async () => {
    rate(5);
    rate(2);
    expect((await results(memberId)).body).toEqual({ results: [] });

    reviews.rounds[0].closedAt = NOW;
    expect((await results(memberId)).body).toEqual({
      results: [{ roundId, closedAt: NOW.toISOString(), average: 3.5 }],
    });

    reviews.submissions.pop();
    expect((await results(memberId)).body).toEqual({ results: [] });
  });

  it('is hidden from anyone outside the Project', async () => {
    expect((await results(outsiderId)).status).toBe(404);
  });
});

describe('buildProgress (UC13)', () => {
  const member = (memberId: string, groupName: string) => ({
    memberId,
    name: memberId.toUpperCase(),
    groupId: groupName,
    groupName,
  });

  it('counts per Group, in natural order, and ignores submissions of Students who left', () => {
    const progress = buildProgress(
      'r',
      [member('a', 'Group 10'), member('b', 'Group 2'), member('c', 'Group 2')],
      new Set(['b', 'left']),
    );
    expect(progress).toMatchObject({ totalMembers: 3, submittedMembers: 1 });
    expect(progress.groups).toEqual([
      {
        groupId: 'Group 2',
        name: 'Group 2',
        totalMembers: 2,
        missingMembers: [{ memberId: 'c', name: 'C' }],
      },
      {
        groupId: 'Group 10',
        name: 'Group 10',
        totalMembers: 1,
        missingMembers: [{ memberId: 'a', name: 'A' }],
      },
    ]);
  });
});
