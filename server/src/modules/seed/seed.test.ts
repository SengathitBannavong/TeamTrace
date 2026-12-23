import { describe, expect, it } from 'vitest';
import { BEHAVIOURS, GROUP_KINDS, IS_FREE_RIDER, type Behaviour } from './domain/Behaviour.js';
import type { IProjectArchiver, ProjectArchive } from './domain/archiveAnalysis.js';
import type { Dataset } from './domain/Dataset.js';
import { generateDataset, SEED_EMAIL_DOMAIN, vnDay } from './domain/generateDataset.js';
import {
  MIN_TASK_DONE,
  MODEL_MIN_STUDENTS,
  previewAnalysis,
  type MemberPreview,
} from './domain/SeedReport.js';
import type { ISeedRepository } from './repository/SeedRepository.js';
import { DEMO_PASSWORD, SeedService } from './service/SeedService.js';

const NOW = new Date('2026-12-09T03:00:00Z');
const SEEDS = [20261, 1, 2, 3, 4, 5];
const data = generateDataset({ now: NOW });

const studentsOf = (d: Dataset, projectId: string) => {
  const groups = new Set(d.groups.filter((g) => g.projectId === projectId).map((g) => g.id));
  return d.members.filter((m) => groups.has(m.groupId));
};

describe('generateDataset: scenarios (ADR 0002)', () => {
  it('is reproducible: the same seed gives the same dataset', () => {
    expect(generateDataset({ now: NOW })).toEqual(data);
    expect(generateDataset({ now: NOW, seed: 7 })).not.toEqual(data);
  });

  it('covers every behaviour and every Group kind', () => {
    expect(new Set(data.members.map((m) => m.behaviour))).toEqual(new Set(BEHAVIOURS));
    expect(new Set(data.groups.map((g) => g.kind))).toEqual(new Set(GROUP_KINDS));
  });

  it('puts a real Free-rider and a worker with a different role in every Group kind', () => {
    for (const kind of GROUP_KINDS) {
      const behaviours = data.groups
        .filter((g) => g.kind === kind)
        .flatMap((g) => data.members.filter((m) => m.groupId === g.id).map((m) => m.behaviour));
      expect(
        behaviours.some((b) => IS_FREE_RIDER[b]),
        kind,
      ).toBe(true);
      expect(
        behaviours.some((b) => !IS_FREE_RIDER[b] && b !== 'NORMAL'),
        kind,
      ).toBe(true);
    }
  });

  it('has one Project where the model runs (≥ 20 Students) and one with rules only', () => {
    const [hybrid, small] = data.projects.map((p) => studentsOf(data, p.id).length);
    expect(hybrid).toBeGreaterThanOrEqual(MODEL_MIN_STUDENTS);
    expect(small).toBeLessThan(MODEL_MIN_STUDENTS);
  });

  it.each(SEEDS)('makes every Group eligible for flags (seed %i, BR-19)', (seed) => {
    const d = generateDataset({ now: NOW, seed });
    for (const p of d.projects.filter((p) => d.groups.some((g) => g.projectId === p.id))) {
      expect(vnDay(NOW) - vnDay(p.startDate)).toBeGreaterThanOrEqual(14);
    }
    for (const g of d.groups) {
      const done = d.tasks.filter((t) => t.groupId === g.id && t.status === 'DONE').length;
      expect(done, g.name).toBeGreaterThanOrEqual(MIN_TASK_DONE);
    }
  });

  it('has a new Project with Students but no Group, open for grouping (UC06, UC23)', () => {
    const open = data.projects.filter((p) => !p.groupingLocked);
    expect(open).toHaveLength(1);
    expect(studentsOf(data, open[0]!.id)).toHaveLength(0);
    expect(data.ungrouped.map((s) => s.projectId)).toEqual(Array(12).fill(open[0]!.id));
  });

  it('puts every Student in at least 2 Projects and some in 3, once each (BR-01)', () => {
    const projectOf = new Map(data.groups.map((g) => [g.id, g.projectId]));
    const joined = [
      ...data.members.map((m) => ({ userId: m.userId, projectId: projectOf.get(m.groupId)! })),
      ...data.ungrouped,
    ];
    expect(new Set(joined.map((j) => `${j.projectId} ${j.userId}`)).size).toBe(joined.length);
    const counts = data.users
      .filter((u) => u.role === 'STUDENT')
      .map((u) => joined.filter((j) => j.userId === u.id).length);
    expect(Math.min(...counts)).toBe(2);
    expect(counts.filter((n) => n === 3)).toHaveLength(8);
  });

  it('uses seed-only accounts, each Student with a Linked GitHub Account', () => {
    expect(data.users.every((u) => u.email.endsWith(`@${SEED_EMAIL_DOMAIN}`))).toBe(true);
    const students = data.users.filter((u) => u.role === 'STUDENT');
    expect(students.every((u) => u.githubLogin && u.githubUserId)).toBe(true);
    expect(new Set(students.map((u) => u.githubLogin)).size).toBe(students.length);
    expect(new Set(students.map((u) => u.studentCode)).size).toBe(students.length);
  });

  it('has exactly one Admin so the admin page can be demoed (#170)', () => {
    const admins = data.users.filter((u) => u.role === 'ADMIN');
    expect(admins.map((u) => u.email)).toEqual([`admin@${SEED_EMAIL_DOMAIN}`]);
  });
});

describe('generateDataset: rows satisfy db/ddl.sql and the business rules', () => {
  it('stores only raw sources, never Indicators, scores or flags (T24 AC3)', () => {
    expect(Object.keys(data).sort()).toEqual(
      [
        'users', 'projects', 'groups', 'members', 'ungrouped', 'tasks', 'taskStatusLogs', 'repositories',
        'commits', 'pullRequests', 'prReviews', 'peerReviewRounds', 'peerReviewSubmissions',
        'peerRatings', 'feedback',
      ].sort(), // prettier-ignore
    );
  });

  it('gives every Group exactly one Group Leader (BR-02)', () => {
    for (const g of data.groups) {
      expect(data.members.filter((m) => m.groupId === g.id && m.isLeader)).toHaveLength(1);
    }
  });

  it('gives every Group feedback, with private ones only to its own members (UC34)', () => {
    for (const g of data.groups) {
      const messages = data.feedback.filter((f) => f.groupId === g.id);
      expect(messages.some((f) => f.studentId === null)).toBe(true);
      expect(messages.some((f) => f.studentId !== null)).toBe(true);
      const members = data.members.filter((m) => m.groupId === g.id).map((m) => m.userId);
      for (const f of messages) if (f.studentId) expect(members).toContain(f.studentId);
    }
  });

  it('keeps Tasks valid: points, DONE ⇔ done_at, deadline in the Project, nothing in the future', () => {
    for (const t of data.tasks) {
      const g = data.groups.find((x) => x.id === t.groupId)!;
      const p = data.projects.find((x) => x.id === g.projectId)!;
      expect([1, 2, 3, 5]).toContain(t.complexityPoints);
      expect(t.status === 'DONE').toBe(t.doneAt !== null);
      expect(+t.deadline).toBeGreaterThan(+p.startDate);
      expect(+t.deadline).toBeLessThan(+p.endDate);
      expect(+t.createdAt).toBeLessThan(+NOW);
      if (t.doneAt) expect(+t.doneAt).toBeGreaterThan(+t.createdAt);
      if (t.doneAt) expect(+t.doneAt).toBeLessThan(+NOW);
    }
  });

  it('logs each Task through the board in order, ending at its status (FR13)', () => {
    for (const t of data.tasks) {
      const logs = data.taskStatusLogs.filter((l) => l.taskId === t.id);
      expect(logs.at(-1)?.toStatus ?? 'TODO').toBe(t.status);
      logs.forEach((l, i) => {
        if (i > 0) expect(l.fromStatus).toBe(logs[i - 1].toStatus);
        if (i > 0) expect(+l.changedAt).toBeGreaterThanOrEqual(+logs[i - 1].changedAt);
      });
      if (t.status === 'DONE') {
        const assignee = data.members.find((m) => m.id === t.assigneeMemberId)!;
        // BR-10: the assignee never confirms their own Task.
        expect(logs.at(-1)!.actorId).not.toBe(assignee.userId);
      }
    }
  });

  it('keeps commits as the sync would store them (BR-25, NFR-10)', () => {
    for (const r of data.repositories) {
      const shas = data.commits.filter((c) => c.repositoryId === r.id).map((c) => c.sha);
      expect(new Set(shas).size).toBe(shas.length);
    }
    for (const c of data.commits) {
      expect(c.sha).toMatch(/^[0-9a-f]{40}$/);
      expect(c.linesChanged).toBeGreaterThanOrEqual(0);
      expect(c.linesChanged).toBeLessThanOrEqual(1000);
      expect(+c.authoredAt).toBeLessThan(+NOW);
    }
  });

  it('keeps Unattributed commits under the 20 % warning in every Group (BR-26)', () => {
    for (const r of data.repositories) {
      const commits = data.commits.filter((c) => c.repositoryId === r.id);
      const unattributed = commits.filter((c) => c.authorLogin === null).length;
      expect(unattributed / commits.length).toBeLessThan(0.2);
    }
  });

  it('makes Peer Reviews complete, closed, 1–5 with a comment and no self-rating (BR-13)', () => {
    for (const r of data.peerReviewRounds) {
      expect(+r.closesAt).toBeGreaterThan(+r.openedAt);
      expect(+r.closedAt).toBeLessThanOrEqual(+NOW);
    }
    for (const s of data.peerReviewSubmissions) {
      const reviewer = data.members.find((m) => m.id === s.reviewerMemberId)!;
      const groupSize = data.members.filter((m) => m.groupId === reviewer.groupId).length;
      const ratings = data.peerRatings.filter((r) => r.submissionId === s.id);
      expect(ratings).toHaveLength(groupSize - 1);
      for (const r of ratings) {
        expect(r.rateeMemberId).not.toBe(reviewer.id);
        expect(r.score).toBeGreaterThanOrEqual(1);
        expect(r.score).toBeLessThanOrEqual(5);
        expect(r.comment.length).toBeGreaterThanOrEqual(1);
      }
    }
  });
});

// The real calculation (analysis/engine) must show each behaviour's signal, whatever the seed.
describe.each(SEEDS)('behaviours through the analysis engine (seed %i)', (seed) => {
  const preview = previewAnalysis(generateDataset({ now: NOW, seed }), NOW);
  const of = (b: Behaviour) => preview.filter((m) => m.behaviour === b);
  const score = (m: MemberPreview) => m.contributionScore!;

  it('scores every member (no Group is "not enough data")', () => {
    expect(preview.every((m) => m.contributionScore !== null)).toBe(true);
  });

  it('INACTIVE: Contribution Score below 0.5 × Fair Share', () => {
    for (const m of of('INACTIVE')) expect(score(m), m.email).toBeLessThan(0.5);
  });

  it('LAST_MINUTE_RUSH: low score and late Tasks (I2)', () => {
    for (const m of of('LAST_MINUTE_RUSH')) {
      expect(score(m), m.email).toBeLessThan(0.6);
      expect(m.indicators.I2, m.email).toBeLessThan(0.5);
    }
  });

  it('TINY_COMMITS: many commit days (I3) but few lines (I4), below Fair Share', () => {
    for (const m of of('TINY_COMMITS')) {
      expect(m.indicators.I3, m.email).toBeGreaterThanOrEqual(0.9);
      expect(m.indicators.I4, m.email).toBeLessThan(0.3);
      expect(score(m), m.email).toBeLessThan(1);
    }
  });

  it('DOC_ROLE: low I3/I4 but good Peer Review, and a score above 0.5', () => {
    for (const m of of('DOC_ROLE')) {
      expect(m.indicators.I3, m.email).toBeLessThan(0.6);
      expect(m.indicators.I4, m.email).toBeLessThan(0.2);
      expect(m.indicators.I6, m.email).toBeGreaterThanOrEqual(0.95);
      expect(score(m), m.email).toBeGreaterThanOrEqual(0.5);
    }
  });

  it('CARRIES_GROUP: far above Fair Share', () => {
    for (const m of of('CARRIES_GROUP')) {
      expect(m.indicators.I1, m.email).toBeGreaterThanOrEqual(1.5);
      expect(score(m), m.email).toBeGreaterThanOrEqual(1.4);
    }
  });

  it('NORMAL, FRONTEND, BACKEND: around Fair Share', () => {
    for (const m of [...of('NORMAL'), ...of('FRONTEND'), ...of('BACKEND')]) {
      expect(score(m), m.email).toBeGreaterThanOrEqual(0.6);
    }
  });

  it('FRONTEND / BACKEND split: lines changed differ a lot although both work fully', () => {
    const fe = Math.min(...of('FRONTEND').map((m) => m.indicators.I4!));
    const be = Math.max(...of('BACKEND').map((m) => m.indicators.I4!));
    expect(fe).toBeGreaterThan(3 * be);
  });

  it('small vs large topic: Fair Share cancels topic size for NORMAL members', () => {
    const mean = (kind: string) => {
      const xs = of('NORMAL').filter((m) => m.kind === kind);
      return xs.reduce((s, m) => s + score(m), 0) / xs.length;
    };
    for (const kind of ['SMALL_TOPIC', 'LARGE_TOPIC']) {
      expect(mean(kind), kind).toBeGreaterThan(0.75);
      expect(mean(kind), kind).toBeLessThan(1.6);
    }
  });
});

describe('small vs large topic volume', () => {
  it('differs at least 4× in lines changed per NORMAL member', () => {
    const lines = (kind: string) => {
      const groups = new Set(data.groups.filter((g) => g.kind === kind).map((g) => g.id));
      const users = new Set(
        data.members
          .filter((m) => groups.has(m.groupId) && m.behaviour === 'NORMAL')
          .map((m) => data.users.find((u) => u.id === m.userId)!.githubLogin),
      );
      // A Student also commits in the repositories of other Projects.
      const repos = new Set(
        data.repositories.filter((r) => groups.has(r.groupId)).map((r) => r.id),
      );
      const total = data.commits
        .filter((c) => repos.has(c.repositoryId) && users.has(c.authorLogin) && !c.isMerge)
        .reduce((s, c) => s + c.linesChanged, 0);
      return total / users.size;
    };
    expect(lines('LARGE_TOPIC')).toBeGreaterThan(4 * lines('SMALL_TOPIC'));
  });
});

describe('SeedService', () => {
  class FakeArchiver implements IProjectArchiver {
    archives: ProjectArchive[] = [];
    async archive(archive: ProjectArchive) {
      this.archives.push(archive);
    }
  }
  class FakeSeedRepository implements ISeedRepository {
    calls: { data: Dataset; passwordHash: string; emailDomain: string }[] = [];
    async replace(data: Dataset, passwordHash: string, emailDomain: string) {
      this.calls.push({ data, passwordHash, emailDomain });
    }
  }
  const hasher = { hash: async (plain: string) => `hashed:${plain}` };

  it('replaces the seed data and returns the labels and the engine preview', async () => {
    const repo = new FakeSeedRepository();

    const { manifest, preview } = await new SeedService(repo, hasher, new FakeArchiver()).run({
      now: NOW,
    });

    expect(repo.calls).toHaveLength(1);
    expect(repo.calls[0]).toMatchObject({
      passwordHash: `hashed:${DEMO_PASSWORD}`,
      emailDomain: SEED_EMAIL_DOMAIN,
    });
    expect(repo.calls[0].data).toEqual(data);
    expect(manifest.seed).toBe(20261);
    expect(manifest.projects.map((p) => p.expectedMode)).toEqual([
      'HYBRID',
      'RULES_ONLY_FEW_STUDENTS',
      'RULES_ONLY_FEW_STUDENTS',
      'RULES_ONLY_FEW_STUDENTS',
      'HYBRID',
      'HYBRID',
    ]);
    expect(preview).toHaveLength(data.members.length);
  });

  it('labels every Student once per Project, with behaviour and the Free-rider ground truth', async () => {
    const { manifest } = await new SeedService(
      new FakeSeedRepository(),
      hasher,
      new FakeArchiver(),
    ).run({ now: NOW });

    const labelled = manifest.projects.flatMap((p) => p.groups.flatMap((g) => g.members));
    expect(labelled).toHaveLength(data.members.length);
    for (const p of manifest.projects) {
      const emails = p.groups.flatMap((g) => g.members.map((m) => m.email));
      expect(new Set(emails).size, p.name).toBe(emails.length);
    }
    for (const m of labelled) {
      expect(m.freeRider).toBe(IS_FREE_RIDER[m.behaviour]);
      expect(m.description.length).toBeGreaterThan(0);
    }
  });

  it('archives the finished Project with an analysis and both kinds of decision (FR46)', async () => {
    const archiver = new FakeArchiver();
    await new SeedService(new FakeSeedRepository(), hasher, archiver).run({ now: NOW });

    const closed = data.projects.filter((p) => p.closedAt);
    expect(closed.map((p) => p.term)).toEqual(['20252']);
    // BR-33: past the 30 days of grace.
    expect(+NOW - +closed[0]!.endDate).toBeGreaterThan(30 * 24 * 3_600_000);

    expect(archiver.archives.map((a) => a.projectId)).toEqual([closed[0]!.id]);
    const { output, freeRiderIds } = archiver.archives[0]!;
    const flagged = output.groups
      .flatMap((g) => g.actions)
      .flatMap((a) => (a.type === 'CREATE' ? [a.candidate.memberId] : []));
    expect(flagged.some((id) => freeRiderIds.has(id))).toBe(true);
    expect(flagged.some((id) => !freeRiderIds.has(id))).toBe(true);
  });

  it('takes the seed from the caller', async () => {
    const repo = new FakeSeedRepository();
    const { manifest } = await new SeedService(repo, hasher, new FakeArchiver()).run({
      now: NOW,
      seed: 42,
    });

    expect(manifest.seed).toBe(42);
    expect(repo.calls[0].data).toEqual(generateDataset({ now: NOW, seed: 42 }));
  });
});
