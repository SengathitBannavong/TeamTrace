import type { PrismaClient } from '../../../common/persistence/prisma.js';
import type {
  CommitSnapshot,
  PullRequestSnapshot,
  ReviewSnapshot,
} from '../domain/GitSnapshots.js';

export interface IGitDataRepository {
  commitsOfProject(projectId: string): Promise<CommitSnapshot[]>;
  commitsOfGroup(groupId: string): Promise<CommitSnapshot[]>;
  pullRequestsOfProject(projectId: string): Promise<PullRequestSnapshot[]>;
  reviewsOfProject(projectId: string): Promise<ReviewSnapshot[]>;
}

type CommitRow = {
  group_id: string;
  author_user_id: string | null;
  day: string;
  lines_changed: number;
  is_merge: boolean;
};

// BR-25: only commits dated inside the Project period count; the day is taken in Asia/Ho_Chi_Minh.
export class PrismaGitDataRepository implements IGitDataRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async commitsOfProject(projectId: string): Promise<CommitSnapshot[]> {
    const rows = await this.prisma.$queryRaw<CommitRow[]>`
      SELECT r.group_id,
             a.author_user_id,
             to_char(c.authored_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS day,
             c.lines_changed,
             c.is_merge
      FROM git_commit c
      JOIN v_commit_author a ON a.commit_id = c.id
      JOIN git_repository r ON r.id = c.git_repository_id
      JOIN student_group g ON g.id = r.group_id
      JOIN project p ON p.id = g.project_id
      WHERE p.id = ${projectId}::uuid
        AND (c.authored_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date BETWEEN p.start_date AND p.end_date
    `;
    return rows.map(toCommit);
  }

  async commitsOfGroup(groupId: string): Promise<CommitSnapshot[]> {
    const rows = await this.prisma.$queryRaw<CommitRow[]>`
      SELECT r.group_id,
             a.author_user_id,
             to_char(c.authored_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS day,
             c.lines_changed,
             c.is_merge
      FROM git_commit c
      JOIN v_commit_author a ON a.commit_id = c.id
      JOIN git_repository r ON r.id = c.git_repository_id
      JOIN student_group g ON g.id = r.group_id
      JOIN project p ON p.id = g.project_id
      WHERE r.group_id = ${groupId}::uuid
        AND (c.authored_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date BETWEEN p.start_date AND p.end_date
    `;
    return rows.map(toCommit);
  }

  async pullRequestsOfProject(projectId: string): Promise<PullRequestSnapshot[]> {
    const rows = await this.prisma.$queryRaw<
      Array<{ group_id: string; number: number; author_user_id: string | null; day: string }>
    >`
      SELECT r.group_id,
             pr.number,
             lga.user_id AS author_user_id,
             to_char(pr.opened_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS day
      FROM pull_request pr
      JOIN git_repository r ON r.id = pr.git_repository_id
      JOIN student_group g ON g.id = r.group_id
      JOIN project p ON p.id = g.project_id
      LEFT JOIN linked_github_account lga ON lga.github_login = pr.author_login
      WHERE p.id = ${projectId}::uuid
        AND (pr.opened_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date BETWEEN p.start_date AND p.end_date
    `;
    return rows.map((row) => ({
      groupId: row.group_id,
      number: row.number,
      authorUserId: row.author_user_id,
      day: row.day,
    }));
  }

  async reviewsOfProject(projectId: string): Promise<ReviewSnapshot[]> {
    const rows = await this.prisma.$queryRaw<
      Array<{
        group_id: string;
        pr_number: number;
        reviewer_user_id: string | null;
        pr_author_user_id: string | null;
        day: string;
      }>
    >`
      SELECT r.group_id,
             pr.number AS pr_number,
             reviewer.user_id AS reviewer_user_id,
             author.user_id AS pr_author_user_id,
             to_char(rv.submitted_at AT TIME ZONE 'Asia/Ho_Chi_Minh', 'YYYY-MM-DD') AS day
      FROM pr_review rv
      JOIN pull_request pr ON pr.id = rv.pull_request_id
      JOIN git_repository r ON r.id = pr.git_repository_id
      JOIN student_group g ON g.id = r.group_id
      JOIN project p ON p.id = g.project_id
      LEFT JOIN linked_github_account reviewer ON reviewer.github_login = rv.reviewer_login
      LEFT JOIN linked_github_account author ON author.github_login = pr.author_login
      WHERE p.id = ${projectId}::uuid
        AND (rv.submitted_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date BETWEEN p.start_date AND p.end_date
    `;
    return rows.map((row) => ({
      groupId: row.group_id,
      prNumber: row.pr_number,
      reviewerUserId: row.reviewer_user_id,
      prAuthorUserId: row.pr_author_user_id,
      day: row.day,
    }));
  }
}

function toCommit(row: CommitRow): CommitSnapshot {
  return {
    groupId: row.group_id,
    authorUserId: row.author_user_id,
    day: row.day,
    linesChanged: row.lines_changed,
    isMerge: row.is_merge,
  };
}
