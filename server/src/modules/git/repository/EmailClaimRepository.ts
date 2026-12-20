import type { PrismaClient } from '../../../common/persistence/prisma.js';
import {
  EmailAlreadyAssignedError,
  type EmailClaim,
  type EmailClaimStatus,
  type UnattributedEmail,
} from '../domain/EmailClaim.js';

export interface IEmailClaimRepository {
  listUnattributed(groupId: string): Promise<UnattributedEmail[]>;
  listByGroup(groupId: string): Promise<EmailClaim[]>;
  findById(claimId: string): Promise<EmailClaim | null>;
  create(groupId: string, userId: string, email: string): Promise<EmailClaim>;
  /**
   * Approving also rejects the other pending claims of the same email in the Group.
   * @returns the decided claims, the requested one first; null when it was no longer pending
   * @throws EmailAlreadyAssignedError when another Student already has the email
   */
  decide(
    claimId: string,
    decision: 'APPROVED' | 'REJECTED',
    actorId: string,
  ): Promise<EmailClaim[] | null>;
}

const WITH_CLAIMANT = {
  app_user_commit_email_claim_user_idToapp_user: { select: { name: true } },
} as const;

type Row = {
  id: string;
  group_id: string;
  user_id: string;
  email: string;
  status: string;
  created_at: Date;
  decided_at: Date | null;
  app_user_commit_email_claim_user_idToapp_user: { name: string };
};

const toClaim = (row: Row): EmailClaim => ({
  id: row.id,
  groupId: row.group_id,
  userId: row.user_id,
  userName: row.app_user_commit_email_claim_user_idToapp_user.name,
  email: row.email,
  status: row.status as EmailClaimStatus,
  createdAt: row.created_at,
  decidedAt: row.decided_at,
});

export class PrismaEmailClaimRepository implements IEmailClaimRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async listUnattributed(groupId: string): Promise<UnattributedEmail[]> {
    const rows = await this.prisma.$queryRaw<
      Array<{ email: string; commits: number; lines: number; first_day: string; last_day: string }>
    >`
      SELECT c.author_email AS email,
             count(*)::int AS commits,
             sum(c.lines_changed)::int AS lines,
             to_char(min(c.authored_at AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD') AS first_day,
             to_char(max(c.authored_at AT TIME ZONE 'Asia/Ho_Chi_Minh'), 'YYYY-MM-DD') AS last_day
      FROM git_commit c
      JOIN v_commit_author a ON a.commit_id = c.id
      JOIN git_repository r ON r.id = c.git_repository_id
      JOIN student_group g ON g.id = r.group_id
      JOIN project p ON p.id = g.project_id
      WHERE r.group_id = ${groupId}::uuid
        AND a.author_user_id IS NULL
        AND NOT c.is_merge
        AND (c.authored_at AT TIME ZONE 'Asia/Ho_Chi_Minh')::date BETWEEN p.start_date AND p.end_date
      GROUP BY c.author_email
      ORDER BY commits DESC, email
    `;
    return rows.map((row) => ({
      email: row.email,
      commits: row.commits,
      linesChanged: row.lines,
      firstDay: row.first_day,
      lastDay: row.last_day,
    }));
  }

  async listByGroup(groupId: string): Promise<EmailClaim[]> {
    const rows = await this.prisma.commit_email_claim.findMany({
      where: { group_id: groupId },
      include: WITH_CLAIMANT,
      orderBy: { created_at: 'desc' },
    });
    return rows.map(toClaim);
  }

  async findById(claimId: string): Promise<EmailClaim | null> {
    const row = await this.prisma.commit_email_claim.findUnique({
      where: { id: claimId },
      include: WITH_CLAIMANT,
    });
    return row && toClaim(row);
  }

  async create(groupId: string, userId: string, email: string): Promise<EmailClaim> {
    const row = await this.prisma.commit_email_claim.create({
      data: { group_id: groupId, user_id: userId, email },
      include: WITH_CLAIMANT,
    });
    return toClaim(row);
  }

  async decide(
    claimId: string,
    decision: 'APPROVED' | 'REJECTED',
    actorId: string,
  ): Promise<EmailClaim[] | null> {
    const decided = { decided_by: actorId, decided_at: new Date() };
    try {
      return await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.commit_email_claim.updateMany({
          where: { id: claimId, status: 'PENDING' },
          data: { status: decision, ...decided },
        });
        if (count !== 1) return null;
        const claim = await tx.commit_email_claim.findUniqueOrThrow({
          where: { id: claimId },
          include: WITH_CLAIMANT,
        });
        if (decision === 'REJECTED') return [toClaim(claim)];
        const others = await tx.commit_email_claim.findMany({
          where: { group_id: claim.group_id, email: claim.email, status: 'PENDING' },
          include: WITH_CLAIMANT,
        });
        await tx.commit_email_claim.updateMany({
          where: { id: { in: others.map((o) => o.id) }, status: 'PENDING' },
          data: { status: 'REJECTED', ...decided },
        });
        return [
          toClaim(claim),
          ...others.map((o) => ({
            ...toClaim(o),
            status: 'REJECTED' as const,
            decidedAt: decided.decided_at,
          })),
        ];
      });
    } catch (error) {
      // uq_email_claim_approved is the final guard when two approvals race.
      if ((error as { code?: unknown }).code === 'P2002') throw new EmailAlreadyAssignedError();
      throw error;
    }
  }
}
