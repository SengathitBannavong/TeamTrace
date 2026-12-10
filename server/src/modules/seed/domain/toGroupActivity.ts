import type { GroupActivity } from '../../analysis/engine/types.js';
import type { Dataset } from './Dataset.js';
import { vnDay } from './generateDataset.js';

// Reduces the raw events to the engine's input with the BR-15 / BR-25 definitions, so the dataset
// can be checked against the real calculation before UC16 reads the same events from the database.
export function toGroupActivity(data: Dataset, groupId: string, now: Date): GroupActivity {
  const members = data.members.filter((m) => m.groupId === groupId);
  const tasks = data.tasks.filter((t) => t.groupId === groupId);
  const repoIds = new Set(data.repositories.filter((r) => r.groupId === groupId).map((r) => r.id));
  const commits = data.commits.filter((c) => repoIds.has(c.repositoryId));
  const prs = data.pullRequests.filter((p) => repoIds.has(p.repositoryId));
  const prAuthor = new Map(prs.map((p) => [p.id, p.authorLogin]));
  const reviews = data.prReviews.filter((r) => prAuthor.has(r.pullRequestId));

  const memberIds = new Set(members.map((m) => m.id));
  const closedRounds = new Set(
    data.peerReviewRounds.filter((r) => r.closedAt <= now).map((r) => r.id),
  );
  const submissions = new Set(
    data.peerReviewSubmissions
      .filter((s) => closedRounds.has(s.roundId) && memberIds.has(s.reviewerMemberId))
      .map((s) => s.id),
  );
  const ratings = data.peerRatings.filter((r) => submissions.has(r.submissionId));
  const loginOf = new Map(data.users.map((u) => [u.id, u.githubLogin]));

  return {
    groupId,
    sources: {
      doneTasks: tasks.filter((t) => t.status === 'DONE').length,
      commits: commits.length,
      reviews: reviews.length,
    },
    members: members.map((m) => {
      const own = tasks.filter((t) => t.assigneeMemberId === m.id);
      const done = own.filter((t) => t.doneAt !== null);
      const overdue = own.filter((t) => t.doneAt === null && t.deadline < now);
      const login = loginOf.get(m.userId);
      const mine = commits.filter((c) => c.authorLogin === login);
      const received = ratings.filter((r) => r.rateeMemberId === m.id).map((r) => r.score);

      return {
        memberId: m.id,
        status: 'ACTIVE' as const,
        donePoints: done.reduce((sum, t) => sum + t.complexityPoints, 0),
        tasksDoneOnTime: done.filter((t) => t.doneAt! <= t.deadline).length,
        tasksDoneOrOverdue: done.length + overdue.length,
        commitDays: new Set(mine.map((c) => vnDay(c.authoredAt))).size,
        linesChanged: mine.filter((c) => !c.isMerge).reduce((sum, c) => sum + c.linesChanged, 0),
        reviewsOfOthers: reviews.filter(
          (r) => r.reviewerLogin === login && prAuthor.get(r.pullRequestId) !== login,
        ).length,
        peerReviewAverage: received.length
          ? received.reduce((sum, s) => sum + s, 0) / received.length
          : null,
      };
    }),
  };
}
