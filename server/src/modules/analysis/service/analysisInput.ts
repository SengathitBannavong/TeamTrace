import type { TaskSnapshot } from '../../task/service/TaskQuery.js';
import type { CommitSnapshot, ReviewSnapshot } from '../../git/service/GitDataQuery.js';
import type { ClosedRoundRatingSnapshot } from '../../peerreview/service/PeerReviewQuery.js';
import type { ProjectRoster } from '../../project/service/GroupService.js';
import type { GroupActivity, MemberActivity } from '../engine/types.js';

export type ProjectActivity = {
  roster: ProjectRoster;
  tasks: TaskSnapshot[];
  commits: CommitSnapshot[];
  reviews: ReviewSnapshot[];
  ratings: ClosedRoundRatingSnapshot[];
  now: Date;
};

const sum = (values: number[]) => values.reduce((total, v) => total + v, 0);

// BR-24: everything is cumulative from the Project start; LEFT members stay in so their history is kept.
export function buildGroupActivity({
  roster,
  tasks,
  commits,
  reviews,
  ratings,
  now,
}: ProjectActivity): GroupActivity[] {
  return roster.groups.map(({ groupId, members }) => {
    // A Student who left and rejoined has two rows: the ACTIVE one owns the activity.
    const owner = new Map<string, string>();
    for (const m of members)
      if (m.status === 'ACTIVE' || !owner.has(m.userId)) owner.set(m.userId, m.memberId);

    const groupTasks = tasks.filter((t) => t.groupId === groupId);
    // BR-25: merge commits are not work.
    const groupCommits = commits.filter((c) => c.groupId === groupId && !c.isMerge);
    const groupReviews = reviews.filter(
      (r) =>
        r.groupId === groupId &&
        (r.reviewerUserId === null || r.reviewerUserId !== r.prAuthorUserId),
    );
    const memberIds = new Set(members.map((m) => m.memberId));

    return {
      groupId,
      sources: {
        doneTasks: groupTasks.filter((t) => t.status === 'DONE').length,
        commits: groupCommits.length,
        reviews: groupReviews.length,
      },
      members: members.map((m): MemberActivity => {
        const mine = owner.get(m.userId) === m.memberId;
        const myTasks = mine ? groupTasks.filter((t) => t.assigneeUserId === m.userId) : [];
        const done = myTasks.filter((t) => t.status === 'DONE');
        const overdue = myTasks.filter((t) => t.status !== 'DONE' && t.deadline < now);
        const myCommits = mine ? groupCommits.filter((c) => c.authorUserId === m.userId) : [];
        const myRatings = ratings
          .filter((r) => r.rateeMemberId === m.memberId && memberIds.has(r.rateeMemberId))
          .map((r) => r.score);
        return {
          memberId: m.memberId,
          status: m.status,
          donePoints: sum(done.map((t) => t.complexityPoints)),
          tasksDoneOnTime: done.filter((t) => t.doneAt !== null && t.doneAt <= t.deadline).length,
          tasksDoneOrOverdue: done.length + overdue.length,
          commitDays: new Set(myCommits.map((c) => c.day)).size,
          linesChanged: sum(myCommits.map((c) => c.linesChanged)),
          reviewsOfOthers: mine
            ? groupReviews.filter((r) => r.reviewerUserId === m.userId).length
            : 0,
          peerReviewAverage: myRatings.length === 0 ? null : sum(myRatings) / myRatings.length,
        };
      }),
    };
  });
}
