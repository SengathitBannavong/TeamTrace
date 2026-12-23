import {
  DEMO_PLAN,
  PROFILES,
  TOPIC_VOLUME,
  type Behaviour,
  type GroupPlan,
  type ProjectPlan,
} from './Behaviour.js';
import type {
  Dataset,
  SeedMember,
  SeedProject,
  SeedRepository,
  SeedTask,
  SeedUser,
  TaskStatus,
} from './Dataset.js';
import { Random } from './Random.js';

export const SEED_EMAIL_DOMAIN = 'seed.teamtrace.test';
export const DEFAULT_SEED = 20261;

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
// BR-25: a commit day is a calendar day in Asia/Ho_Chi_Minh (UTC+7, no daylight saving).
const VN_OFFSET = 7 * HOUR;
export const vnDay = (t: Date | number) => Math.floor((+t + VN_OFFSET) / DAY);
const vnDayStart = (day: number) => day * DAY - VN_OFFSET;

const FAMILY = ['Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Vũ', 'Đặng', 'Bùi'];
const GIVEN = [
  'An', 'Bình', 'Chi', 'Dũng', 'Giang', 'Hà', 'Huy', 'Khánh', 'Linh', 'Minh',
  'Nam', 'Ngọc', 'Phong', 'Quân', 'Thảo', 'Trang', 'Tuấn', 'Vy', 'Yến',
]; // prettier-ignore
const TASK_VERBS = [
  'Implement',
  'Design',
  'Write',
  'Test',
  'Fix',
  'Review',
  'Document',
  'Refactor',
];
const TASK_OBJECTS = [
  'login page', 'task board', 'API endpoint', 'database schema', 'report screen', 'user guide',
  'unit tests', 'UI mock-up', 'deployment script', 'search filter', 'notification list',
]; // prettier-ignore
const POINTS = [1, 2, 2, 3, 3, 5] as const;
const COMMENTS: Record<number, string> = {
  1: 'Hardly took part in the work this round.',
  2: 'Did a small part and was often hard to reach.',
  3: 'Did the assigned part, sometimes late.',
  4: 'Reliable and finished the assigned work.',
  5: 'Did a lot and helped everyone else.',
};

export type GenerateOptions = { seed?: number; now: Date; plan?: ProjectPlan[] };

type Context = {
  rng: Random;
  now: number;
  data: Dataset;
  counters: { student: number; repo: number; review: number };
};

export function generateDataset({ seed = DEFAULT_SEED, now, plan = DEMO_PLAN }: GenerateOptions) {
  const ctx: Context = {
    rng: new Random(seed),
    now: +now,
    data: {
      users: [],
      projects: [],
      groups: [],
      members: [],
      ungrouped: [],
      tasks: [],
      taskStatusLogs: [],
      repositories: [],
      commits: [],
      pullRequests: [],
      prReviews: [],
      peerReviewRounds: [],
      peerReviewSubmissions: [],
      peerRatings: [],
      feedback: [],
    },
    counters: { student: 0, repo: 0, review: 5_000_000 },
  };

  const instructor: SeedUser = {
    id: ctx.rng.uuid(),
    name: 'Giảng viên Demo',
    email: `instructor@${SEED_EMAIL_DOMAIN}`,
    role: 'INSTRUCTOR',
    studentCode: null,
    githubUserId: null,
    githubLogin: null,
  };
  ctx.data.users.push(instructor);

  plan.forEach((p, i) => addProject(ctx, p, i, instructor.id));

  // Added last so the ids of the generated Projects stay the same for a given seed.
  ctx.data.users.push({
    id: ctx.rng.uuid(),
    name: 'Quản trị viên Demo',
    email: `admin@${SEED_EMAIL_DOMAIN}`,
    role: 'ADMIN',
    studentCode: null,
    githubUserId: null,
    githubLogin: null,
  });
  addFeedback(ctx);
  return ctx.data;
}

// Neutral about contribution: the Instructor has not judged anyone yet.
const GROUP_FEEDBACK = [
  'tiến độ đúng kế hoạch. Tuần tới nhóm hãy hoàn thiện phần kiểm thử và cập nhật tài liệu.',
  'các Task nên chia nhỏ hơn để dễ theo dõi. Mỗi Task chỉ nên làm trong 2–3 ngày.',
  'phần demo tốt. Nhóm nhớ review Pull Request của nhau trước khi merge.',
];
const PRIVATE_FEEDBACK =
  'Em làm tốt vai trò Group Leader. Hãy nhắc các bạn cập nhật trạng thái Task hằng tuần.';

/** One message per Group and a private one to its Leader, in the last days of the Project. */
function addFeedback({ rng, now, data }: Context) {
  data.groups.forEach((group, i) => {
    const { instructorId, closedAt } = data.projects.find((p) => p.id === group.projectId)!;
    const end = closedAt ? +closedAt : now;
    const leader = data.members.find((m) => m.groupId === group.id && m.isLeader)!;
    const message = (studentId: string | null, content: string, daysAgo: number) =>
      data.feedback.push({
        id: rng.uuid(),
        groupId: group.id,
        studentId,
        instructorId,
        content,
        createdAt: new Date(end - daysAgo * DAY),
      });
    // Shifted per Project, so a Student in several Projects reads different messages.
    const text =
      GROUP_FEEDBACK[
        (i + data.projects.findIndex((p) => p.id === group.projectId)) % GROUP_FEEDBACK.length
      ]!;
    message(null, `Đề tài “${group.topic}”: ${text}`, 6 + (i % 5));
    message(leader.userId, PRIVATE_FEEDBACK, 2 + (i % 3));
  });
}

function addProject(base: Context, plan: ProjectPlan, index: number, instructorId: string) {
  // The clock moves back for an archived Project; ids, counters and rows stay shared.
  const ctx = plan.archive ? { ...base, now: base.now - plan.archive.weeksAgo * 7 * DAY } : base;
  const { rng, now, data } = ctx;
  const startDay = vnDay(now) - plan.weeksElapsed * 7;
  const project: SeedProject = {
    id: rng.uuid(),
    name: plan.name,
    term: plan.archive?.term ?? '20261',
    courseCode: plan.courseCode ?? 'IT4490',
    classCode: String(157240 + index),
    startDate: new Date(startDay * DAY),
    endDate: new Date((vnDay(now) + plan.weeksLeft * 7) * DAY),
    joinCode: `SEED${index + 1}${rng.hex(3).toUpperCase()}`,
    instructorId,
    closedAt: plan.archive ? new Date(now) : null,
    groupingLocked: plan.groups.length > 0,
  };
  data.projects.push(project);

  plan.groups.forEach((groupPlan, g) => {
    // Dealt out in turn, so teammates differ from one Project to the next.
    const existing = plan.students?.filter((_, i) => i % plan.groups.length === g);
    addGroup(ctx, project, startDay, groupPlan, existing);
  });

  const start = vnDayStart(startDay);
  for (let i = 0; i < (plan.ungrouped ?? 0); i++) {
    data.ungrouped.push({
      projectId: project.id,
      userId: addStudent(ctx).id,
      joinedAt: new Date(start + DAY),
    });
  }
  // Peer Review happens inside a Group.
  if (plan.groups.length === 0) return;
  const firstOpen = start + Math.round((now - start) * 0.45);
  addPeerReviewRound(ctx, project, firstOpen, firstOpen + 7 * DAY);
  addPeerReviewRound(ctx, project, now - 9 * DAY, now - 2 * DAY);
}

function addGroup(
  ctx: Context,
  project: SeedProject,
  startDay: number,
  plan: GroupPlan,
  existing?: number[],
) {
  const { rng, now, data } = ctx;
  const volume = TOPIC_VOLUME[plan.kind];
  const start = vnDayStart(startDay);
  const groupId = rng.uuid();
  const { name, kind, topic, description, documentUrl = null } = plan;
  data.groups.push({
    id: groupId,
    projectId: project.id,
    name,
    kind,
    topic,
    description,
    documentUrl,
  });

  const repo: SeedRepository = {
    id: rng.uuid(),
    groupId,
    githubRepoId: 900_000 + ++ctx.counters.repo,
    fullName: `seed-demo/teamtrace-demo-${ctx.counters.repo}`,
    syncedAt: new Date(now - HOUR),
  };
  data.repositories.push(repo);

  const members = plan.members.map((behaviour, i) => {
    const user = existing ? studentByNumber(data, existing[i]!) : addStudent(ctx);
    const member: SeedMember = {
      id: rng.uuid(),
      groupId,
      userId: user.id,
      isLeader: i === 0,
      joinedAt: new Date(start + DAY),
      behaviour,
    };
    data.members.push(member);
    return { member, user };
  });

  const activeFrom = (b: Behaviour) => start + PROFILES[b].startsAt * (now - start);
  const confirmer = (assignee: SeedMember) =>
    (assignee.isLeader ? members[1] : members[0]).member.userId;

  for (const { member, user } of members) {
    const profile = PROFILES[member.behaviour];
    const from = activeFrom(member.behaviour);

    const taskCount = Math.max(1, Math.round(7 * profile.taskWeight * volume));
    for (let i = 0; i < taskCount; i++) {
      addTask(ctx, {
        groupId,
        start,
        member,
        userId: user.id,
        from,
        confirmerId: confirmer(member),
      });
    }

    addCommits(ctx, repo, user, member.behaviour, startDay, from, volume);

    const activeWeeks = (now - from) / (7 * DAY);
    const prCount = Math.round(profile.prsPerWeek * activeWeeks * Math.sqrt(volume));
    for (let i = 0; i < prCount; i++) {
      const pr = {
        id: rng.uuid(),
        repositoryId: repo.id,
        number: data.pullRequests.filter((p) => p.repositoryId === repo.id).length + 1,
        authorLogin: user.githubLogin!,
        openedAt: new Date(from + rng.next() * (now - DAY - from)),
      };
      data.pullRequests.push(pr);
      for (const other of members) {
        if (other.member === member) continue;
        const submittedAt = +pr.openedAt + rng.int(1, 48) * HOUR;
        if (submittedAt > now || submittedAt < activeFrom(other.member.behaviour)) continue;
        if (!rng.chance(PROFILES[other.member.behaviour].reviewRate)) continue;
        data.prReviews.push({
          id: rng.uuid(),
          pullRequestId: pr.id,
          githubReviewId: ++ctx.counters.review,
          reviewerLogin: other.user.githubLogin!,
          submittedAt: new Date(submittedAt),
        });
      }
    }
  }

  // Unmatched author emails stay Unattributed (UC12), kept well under the 20 % warning (BR-26).
  for (let i = 0; i < 2; i++) {
    data.commits.push({
      id: rng.uuid(),
      repositoryId: repo.id,
      sha: rng.hex(40),
      authorEmail: 'old-laptop@users.noreply.github.com',
      authorLogin: null,
      authoredAt: new Date(start + rng.int(2, 20) * DAY),
      linesChanged: rng.int(5, 60),
      isMerge: false,
    });
  }
}

const studentByNumber = (data: Dataset, n: number) =>
  data.users.filter((u) => u.role === 'STUDENT')[n - 1]!;

function addStudent(ctx: Context): SeedUser {
  const n = ++ctx.counters.student;
  const nn = String(n).padStart(2, '0');
  const user: SeedUser = {
    id: ctx.rng.uuid(),
    name: `${FAMILY[(n - 1) % FAMILY.length]} ${GIVEN[(n - 1) % GIVEN.length]}`,
    email: `student${nn}@${SEED_EMAIL_DOMAIN}`,
    role: 'STUDENT',
    // An intake year far in the future, so it is never a real Student's code.
    studentCode: `2099${String(n).padStart(4, '0')}`,
    githubUserId: 70_000_000 + n,
    githubLogin: `seed-student${nn}`,
  };
  ctx.data.users.push(user);
  return user;
}

type TaskInput = {
  groupId: string;
  start: number;
  member: SeedMember;
  userId: string;
  from: number;
  confirmerId: string;
};

function addTask(ctx: Context, { groupId, start, member, userId, from, confirmerId }: TaskInput) {
  const { rng, now, data } = ctx;
  const profile = PROFILES[member.behaviour];

  const deadline = start + 7 * DAY + rng.next() * (now + 14 * DAY - start - 7 * DAY);
  const createdAt = Math.max(start + HOUR, Math.min(now - DAY, deadline - rng.int(5, 14) * DAY));
  const overdue = deadline < now;
  const done = rng.chance(overdue ? profile.doneRate : profile.doneRate * 0.3);

  let doneAt: number | null = null;
  if (done) {
    const target = rng.chance(profile.onTimeRate)
      ? deadline - rng.int(1, 72) * HOUR
      : deadline + rng.int(24, 144) * HOUR;
    const earliest = Math.max(createdAt + 2 * HOUR, from);
    doneAt = Math.min(Math.max(target, earliest), now - HOUR);
    if (doneAt < earliest) doneAt = null;
  }

  const status: TaskStatus = doneAt ? 'DONE' : overdue || rng.chance(0.5) ? 'IN_PROGRESS' : 'TODO';
  const task: SeedTask = {
    id: rng.uuid(),
    groupId,
    assigneeMemberId: member.id,
    title: `${rng.pick(TASK_VERBS)} ${rng.pick(TASK_OBJECTS)}`,
    deadline: new Date(deadline),
    complexityPoints: rng.pick(POINTS),
    status,
    doneAt: doneAt === null ? null : new Date(doneAt),
    createdAt: new Date(createdAt),
  };
  data.tasks.push(task);

  const log = (fromStatus: TaskStatus, toStatus: TaskStatus, actorId: string, at: number) =>
    data.taskStatusLogs.push({
      id: rng.uuid(),
      taskId: task.id,
      fromStatus,
      toStatus,
      actorId,
      changedAt: new Date(at),
    });

  const startedAt = doneAt ?? Math.min(now - HOUR, Math.max(createdAt, from) + DAY);
  if (status === 'TODO') return;
  if (doneAt === null) {
    log('TODO', 'IN_PROGRESS', userId, startedAt);
    return;
  }
  const span = doneAt - createdAt;
  log('TODO', 'IN_PROGRESS', userId, createdAt + span * 0.3);
  log('IN_PROGRESS', 'IN_REVIEW', userId, createdAt + span * 0.9);
  log('IN_REVIEW', 'DONE', confirmerId, doneAt);
}

function addCommits(
  ctx: Context,
  repo: SeedRepository,
  user: SeedUser,
  behaviour: Behaviour,
  startDay: number,
  from: number,
  volume: number,
) {
  const { rng, now, data } = ctx;
  const profile = PROFILES[behaviour];
  const dayRate = Math.min(0.95, profile.commitDayRate * Math.sqrt(volume));

  for (let day = startDay; day < vnDay(now); day++) {
    const dayStart = vnDayStart(day);
    if (dayStart < from - DAY || !rng.chance(dayRate)) continue;
    const count = rng.int(...profile.commitsPerDay);
    for (let i = 0; i < count; i++) {
      const lines = Math.round(rng.int(...profile.linesPerCommit) * volume);
      data.commits.push({
        id: rng.uuid(),
        repositoryId: repo.id,
        sha: rng.hex(40),
        authorEmail: user.email,
        authorLogin: user.githubLogin,
        authoredAt: new Date(dayStart + rng.int(8, 22) * HOUR + rng.int(0, 3599) * 1000),
        // BR-25: the sync caps each commit at 1,000 lines before storing it.
        linesChanged: Math.max(1, Math.min(1000, lines)),
        isMerge: false,
      });
    }
    // Group Leaders merge pull requests; I4 leaves merge commits out (BR-25).
    if (behaviour !== 'DOC_ROLE' && rng.chance(0.1)) {
      data.commits.push({
        id: rng.uuid(),
        repositoryId: repo.id,
        sha: rng.hex(40),
        authorEmail: user.email,
        authorLogin: user.githubLogin,
        authoredAt: new Date(dayStart + 23 * HOUR),
        linesChanged: rng.int(100, 1000),
        isMerge: true,
      });
    }
  }
}

function addPeerReviewRound(
  ctx: Context,
  project: SeedProject,
  openedAt: number,
  closesAt: number,
) {
  const { rng, data } = ctx;
  const round = {
    id: rng.uuid(),
    projectId: project.id,
    openedAt: new Date(openedAt),
    closesAt: new Date(closesAt),
    closedAt: new Date(closesAt),
  };
  data.peerReviewRounds.push(round);

  for (const group of data.groups.filter((g) => g.projectId === project.id)) {
    const members = data.members.filter((m) => m.groupId === group.id);
    for (const reviewer of members) {
      // BR-13: not submitting carries no penalty; inactive members mostly skip it.
      if (reviewer.behaviour === 'INACTIVE' && !rng.chance(0.3)) continue;
      const submission = {
        id: rng.uuid(),
        roundId: round.id,
        reviewerMemberId: reviewer.id,
        submittedAt: new Date(openedAt + rng.next() * (closesAt - openedAt)),
      };
      data.peerReviewSubmissions.push(submission);
      for (const ratee of members) {
        if (ratee === reviewer) continue;
        const raw = PROFILES[ratee.behaviour].peerScore + (rng.next() - 0.5) * 1.2;
        const score = Math.min(5, Math.max(1, Math.round(raw)));
        data.peerRatings.push({
          submissionId: submission.id,
          rateeMemberId: ratee.id,
          score,
          comment: COMMENTS[score],
        });
      }
    }
  }
}
