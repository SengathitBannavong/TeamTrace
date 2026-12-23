import { AppError } from '../../../common/http/errors.js';
import type { PrismaClient } from '../../../common/persistence/prisma.js';
import type {
  ExplanationRecord,
  FlagEventRecord,
  FlagRecord,
  FlagStatus,
  MemberIndicators,
} from '../domain/Flag.js';
import type { FlagSource } from '../engine/flags.js';

export type FlagTransition = {
  flagId: string;
  version: number;
  from: FlagStatus;
  to: FlagStatus;
  actorId: string;
  reason: string;
  score: number | null;
  indicators: MemberIndicators['values']; // snapshot; empty = none
};

export interface IFlagRepository {
  listByProject(projectId: string, status?: FlagStatus): Promise<FlagRecord[]>;
  listByUser(userId: string): Promise<FlagRecord[]>;
  findById(flagId: string): Promise<FlagRecord | null>;
  listEvents(flagId: string): Promise<FlagEventRecord[]>;
  listExplanations(flagId: string): Promise<ExplanationRecord[]>;
  latestIndicators(memberId: string): Promise<MemberIndicators>;
  /** @returns false when `version` or `from` no longer matches (another decision came first) */
  transition(change: FlagTransition): Promise<boolean>;
  addExplanation(
    flagId: string,
    content: string,
    evidenceLink: string | null,
  ): Promise<ExplanationRecord>;
}

const INCLUDE = {
  group_member: {
    include: {
      app_user: { select: { name: true, student_code: true } },
      student_group: { select: { id: true, name: true, project_id: true } },
    },
  },
  // Every flag_event carries the score at its time; the newest one is the number the Instructor sees.
  flag_event: {
    where: { contribution_score: { not: null } },
    orderBy: { occurred_at: 'desc' },
    take: 1,
  },
} as const;

const num = (value: { toString(): string } | null | undefined) =>
  value == null ? null : Number(value);

export class PrismaFlagRepository implements IFlagRepository {
  constructor(private readonly prisma: PrismaClient) {}

  private toRecord = (
    row: Awaited<ReturnType<PrismaFlagRepository['query']>>[number],
  ): FlagRecord => ({
    id: row.id,
    memberId: row.group_member_id,
    userId: row.group_member.user_id,
    studentName: row.group_member.app_user.name,
    studentCode: row.group_member.app_user.student_code,
    groupId: row.group_member.student_group.id,
    groupName: row.group_member.student_group.name,
    projectId: row.group_member.student_group.project_id,
    status: row.status as FlagStatus,
    source: row.source as FlagSource,
    explanation: row.explanation,
    contributionScore: num(row.flag_event[0]?.contribution_score),
    version: row.version,
    createdAt: row.created_at,
  });

  private query(where: object) {
    return this.prisma.contribution_flag.findMany({
      where,
      include: INCLUDE,
      orderBy: { created_at: 'desc' },
    });
  }

  async listByProject(projectId: string, status?: FlagStatus) {
    const rows = await this.query({
      group_member: { student_group: { project_id: projectId } },
      ...(status ? { status } : {}),
    });
    return rows.map(this.toRecord);
  }

  async listByUser(userId: string) {
    return (await this.query({ group_member: { user_id: userId } })).map(this.toRecord);
  }

  async findById(flagId: string) {
    const [row] = await this.query({ id: flagId });
    return row ? this.toRecord(row) : null;
  }

  async listEvents(flagId: string): Promise<FlagEventRecord[]> {
    const rows = await this.prisma.flag_event.findMany({
      where: { flag_id: flagId },
      include: { app_user: { select: { name: true } } },
      orderBy: [{ occurred_at: 'asc' }, { created_at: 'asc' }],
    });
    return rows.map((e) => ({
      fromStatus: e.from_status as FlagStatus | null,
      toStatus: e.to_status as FlagStatus,
      actorName: e.app_user?.name ?? null,
      reason: e.reason,
      contributionScore: num(e.contribution_score),
      occurredAt: e.occurred_at,
    }));
  }

  async listExplanations(flagId: string): Promise<ExplanationRecord[]> {
    const rows = await this.prisma.explanation.findMany({
      where: { flag_id: flagId },
      orderBy: { submitted_at: 'asc' },
    });
    return rows.map((e) => ({
      id: e.id,
      content: e.content,
      evidenceLink: e.evidence_link,
      submittedAt: e.submitted_at,
    }));
  }

  async latestIndicators(memberId: string): Promise<MemberIndicators> {
    const score = await this.prisma.member_score.findFirst({
      where: { group_member_id: memberId, analysis_run: { status: 'SUCCEEDED' } },
      orderBy: { created_at: 'desc' },
    });
    if (!score) return { score: null, values: [] };
    const values = await this.prisma.indicator_value.findMany({
      where: { analysis_run_id: score.analysis_run_id, group_member_id: memberId },
      orderBy: { indicator_code: 'asc' },
    });
    return {
      score: Number(score.contribution_score),
      values: values.map((v) => ({ code: v.indicator_code, value: Number(v.value) })),
    };
  }

  async transition(c: FlagTransition): Promise<boolean> {
    try {
      return await this.prisma.$transaction(async (tx) => {
        const { count } = await tx.contribution_flag.updateMany({
          where: { id: c.flagId, version: c.version, status: c.from },
          data: { status: c.to, version: { increment: 1 } },
        });
        if (count === 0) return false;
        const event = await tx.flag_event.create({
          data: {
            flag_id: c.flagId,
            actor_id: c.actorId,
            from_status: c.from,
            to_status: c.to,
            reason: c.reason,
            contribution_score: c.score,
          },
        });
        await tx.flag_event_indicator.createMany({
          data: c.indicators.map((i) => ({
            flag_event_id: event.id,
            indicator_code: i.code,
            value: i.value,
          })),
        });
        return true;
      });
    } catch (err) {
      // uq_flag_undecided: the member already has another undecided flag, so this one cannot reopen.
      if ((err as { code?: string }).code === 'P2002') {
        throw new AppError('INVALID_TRANSITION', 'The Student already has an open flag');
      }
      throw err;
    }
  }

  async addExplanation(flagId: string, content: string, evidenceLink: string | null) {
    const e = await this.prisma.explanation.create({
      data: { flag_id: flagId, content, evidence_link: evidenceLink },
    });
    return {
      id: e.id,
      content: e.content,
      evidenceLink: e.evidence_link,
      submittedAt: e.submitted_at,
    };
  }
}
