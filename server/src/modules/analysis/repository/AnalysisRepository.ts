import type { PrismaClient } from '../../../common/persistence/prisma.js';
import { AppError } from '../../../common/http/errors.js';
import type { AnalysisRun, AnalysisTrigger, SavedRun } from '../domain/AnalysisRun.js';
import type { MemberFlag, MemberResult } from '../domain/MemberReport.js';
import type { ProjectResults, ReportFlag } from '../domain/Report.js';
import type { AnalysisOutput } from '../engine/analysisEngine.js';
import type { ExistingFlag, FlagStatus } from '../engine/flagLifecycle.js';
import type { FlagRule } from '../engine/flagRules.js';
import type { AnalysisMode, FlagSource } from '../engine/flags.js';
import type { GroupLabel } from '../engine/groupLabels.js';
import { INDICATOR_CODES, type IndicatorCode } from '../engine/types.js';

export interface IAnalysisRepository {
  /** @throws AppError ALREADY_RUNNING when the Project has a RUNNING run */
  startRun(
    projectId: string,
    trigger: AnalysisTrigger,
    triggeredBy: string | null,
  ): Promise<AnalysisRun>;
  findRun(runId: string): Promise<AnalysisRun | null>;
  loadExistingFlags(projectId: string): Promise<ExistingFlag[]>;
  saveRun(runId: string, projectId: string, output: AnalysisOutput): Promise<SavedRun>;
  failRun(runId: string, error: string): Promise<void>;
  failInterruptedRuns(): Promise<number>;
  /** @returns null when the Project has no SUCCEEDED run yet */
  findMemberResult(
    projectId: string,
    groupId: string,
    memberId: string,
  ): Promise<MemberResult | null>;
  listMemberFlags(memberId: string): Promise<MemberFlag[]>;
  /** @returns null when the Project has no SUCCEEDED run yet */
  findProjectResults(projectId: string): Promise<ProjectResults | null>;
  /** The latest flag of each member that the system has not closed, keyed by member id. */
  listCurrentFlags(projectId: string): Promise<Map<string, ReportFlag>>;
}

const UNDECIDED = ['OPEN', 'AWAITING_EXPLANATION'];
const DATA_CHANGED = 'DATA_CHANGED';

type RunRow = {
  id: string;
  project_id: string;
  status: string;
  mode: string | null;
  started_at: Date;
  finished_at: Date | null;
};

const toRun = (row: RunRow, newFlags: number): AnalysisRun => ({
  id: row.id,
  projectId: row.project_id,
  status: row.status as AnalysisRun['status'],
  mode: row.mode as AnalysisRun['mode'],
  startedAt: row.started_at,
  finishedAt: row.finished_at,
  newFlags,
});

export class PrismaAnalysisRepository implements IAnalysisRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async startRun(
    projectId: string,
    trigger: AnalysisTrigger,
    triggeredBy: string | null,
  ): Promise<AnalysisRun> {
    try {
      const row = await this.prisma.analysis_run.create({
        data: { project_id: projectId, trigger, triggered_by: triggeredBy },
      });
      return toRun(row, 0);
    } catch (err) {
      if ((err as { code?: string }).code === 'P2002') {
        throw new AppError('ALREADY_RUNNING', 'An analysis is already running for this Project');
      }
      throw err;
    }
  }

  // A run creates flags only while it runs and runs never overlap, so created_at inside the window identifies them.
  async findRun(runId: string): Promise<AnalysisRun | null> {
    const row = await this.prisma.analysis_run.findFirst({ where: { id: runId } });
    if (!row) return null;
    const newFlags = await this.prisma.contribution_flag.count({
      where: {
        created_at: { gte: row.started_at, ...(row.finished_at ? { lte: row.finished_at } : {}) },
        group_member: { student_group: { project_id: row.project_id } },
      },
    });
    return toRun(row, newFlags);
  }

  async loadExistingFlags(projectId: string): Promise<ExistingFlag[]> {
    const flags = await this.prisma.contribution_flag.findMany({
      where: { group_member: { student_group: { project_id: projectId } } },
      include: {
        // DATA_CHANGED events repeat the status without a decision, so only Instructor decisions carry the score.
        flag_event: {
          where: { to_status: { in: ['CONFIRMED', 'REJECTED'] }, actor_id: { not: null } },
          orderBy: { occurred_at: 'desc' },
          take: 1,
        },
      },
    });
    return flags.map((flag) => {
      const score = flag.flag_event[0]?.contribution_score;
      return {
        flagId: flag.id,
        memberId: flag.group_member_id,
        status: flag.status as FlagStatus,
        source: flag.source as FlagSource,
        rules: (flag.rule_codes ? flag.rule_codes.split(',') : []) as FlagRule[],
        decidedScore: score == null ? null : Number(score),
      };
    });
  }

  saveRun(runId: string, projectId: string, output: AnalysisOutput): Promise<SavedRun> {
    return this.prisma.$transaction(async (tx) => {
      const saved: SavedRun = { newFlags: 0, dataChangedFlags: 0 };
      const closeFlag = async (flagId: string, reason: string | null) => {
        const flag = await tx.contribution_flag.findFirst({
          where: { id: flagId, status: { in: UNDECIDED } },
        });
        if (!flag) return;
        await tx.contribution_flag.update({
          where: { id: flagId },
          data: { status: 'AUTO_CLOSED', last_run_id: runId },
        });
        await tx.flag_event.create({
          data: { flag_id: flagId, from_status: flag.status, to_status: 'AUTO_CLOSED', reason },
        });
      };

      const leavers = await tx.contribution_flag.findMany({
        where: {
          status: { in: UNDECIDED },
          group_member: { status: 'LEFT', student_group: { project_id: projectId } },
        },
        select: { id: true },
      });
      for (const { id } of leavers) await closeFlag(id, 'MEMBER_LEFT');

      for (const group of output.groups) {
        await tx.group_result.create({
          data: { analysis_run_id: runId, group_id: group.groupId, label: group.label },
        });
        await tx.group_excluded_indicator.createMany({
          data: group.scores.dropped.map((code) => ({
            analysis_run_id: runId,
            group_id: group.groupId,
            indicator_code: code,
          })),
        });
        for (const [memberId, score] of group.scores.scores) {
          if (score === null) continue;
          await tx.member_score.create({
            data: {
              analysis_run_id: runId,
              group_member_id: memberId,
              contribution_score: score,
              model_anomaly: output.modelAnomaly.get(memberId) ?? null,
            },
          });
          const values = group.indicators.members.get(memberId);
          await tx.indicator_value.createMany({
            data: INDICATOR_CODES.flatMap((code) => {
              const value = values?.[code];
              return value == null
                ? []
                : [
                    {
                      analysis_run_id: runId,
                      group_member_id: memberId,
                      indicator_code: code,
                      value,
                    },
                  ];
            }),
          });
        }

        for (const action of group.actions) {
          if (action.type === 'CREATE') {
            const flag = await tx.contribution_flag.create({
              data: {
                group_member_id: action.candidate.memberId,
                last_run_id: runId,
                source: action.candidate.source,
                explanation: action.candidate.reasons.join('; '),
                rule_codes: [...action.candidate.rules].sort().join(','),
              },
            });
            await tx.flag_event.create({
              data: {
                flag_id: flag.id,
                to_status: 'OPEN',
                contribution_score: action.score,
              },
            });
            saved.newFlags += 1;
          } else if (action.type === 'UPDATE') {
            await tx.contribution_flag.updateMany({
              where: { id: action.flagId, status: { in: UNDECIDED } },
              data: {
                source: action.candidate.source,
                explanation: action.candidate.reasons.join('; '),
                rule_codes: [...action.candidate.rules].sort().join(','),
                last_run_id: runId,
              },
            });
          } else if (action.type === 'AUTO_CLOSE') {
            await closeFlag(action.flagId, null);
          } else {
            // BR-21: tell the Instructor once per decision; the event is the "already told" marker.
            const decision = await tx.flag_event.findFirst({
              where: { flag_id: action.flagId, to_status: 'CONFIRMED', actor_id: { not: null } },
              orderBy: { occurred_at: 'desc' },
              select: { occurred_at: true },
            });
            const told = await tx.flag_event.count({
              where: {
                flag_id: action.flagId,
                reason: DATA_CHANGED,
                ...(decision ? { occurred_at: { gt: decision.occurred_at } } : {}),
              },
            });
            if (told > 0) continue;
            await tx.flag_event.create({
              data: {
                flag_id: action.flagId,
                from_status: 'CONFIRMED',
                to_status: 'CONFIRMED',
                reason: DATA_CHANGED,
                contribution_score: action.score,
              },
            });
            saved.dataChangedFlags += 1;
          }
        }
      }

      await tx.analysis_run.update({
        where: { id: runId },
        data: { status: 'SUCCEEDED', mode: output.mode, finished_at: new Date() },
      });
      return saved;
    });
  }

  async failRun(runId: string, error: string): Promise<void> {
    await this.prisma.analysis_run.update({
      where: { id: runId },
      data: { status: 'FAILED', error, finished_at: new Date() },
    });
  }

  // NFR-01: the report reads stored results of the latest SUCCEEDED run, never recomputes.
  async findMemberResult(
    projectId: string,
    groupId: string,
    memberId: string,
  ): Promise<MemberResult | null> {
    const run = await this.prisma.analysis_run.findFirst({
      where: { project_id: projectId, status: 'SUCCEEDED' },
      orderBy: { finished_at: 'desc' },
    });
    if (!run) return null;
    const [group, excluded, score, values] = await Promise.all([
      this.prisma.group_result.findFirst({
        where: { analysis_run_id: run.id, group_id: groupId },
      }),
      this.prisma.group_excluded_indicator.findMany({
        where: { analysis_run_id: run.id, group_id: groupId },
        orderBy: { indicator_code: 'asc' },
      }),
      this.prisma.member_score.findFirst({
        where: { analysis_run_id: run.id, group_member_id: memberId },
      }),
      this.prisma.indicator_value.findMany({
        where: { analysis_run_id: run.id, group_member_id: memberId },
      }),
    ]);
    return {
      run: {
        id: run.id,
        finishedAt: run.finished_at ?? run.started_at,
        mode: run.mode as AnalysisMode,
      },
      groupLabel: (group?.label ?? null) as GroupLabel | null,
      excludedIndicators: excluded.map((e) => e.indicator_code as IndicatorCode),
      contributionScore: score ? Number(score.contribution_score) : null,
      indicators: Object.fromEntries(
        values.map((v) => [v.indicator_code as IndicatorCode, Number(v.value)]),
      ),
    };
  }

  async listMemberFlags(memberId: string): Promise<MemberFlag[]> {
    const flags = await this.prisma.contribution_flag.findMany({
      where: { group_member_id: memberId },
      orderBy: { created_at: 'desc' },
      include: {
        flag_event: {
          where: { actor_id: { not: null } },
          orderBy: { occurred_at: 'desc' },
          take: 1,
          include: { app_user: { select: { name: true } } },
        },
      },
    });
    return flags.map((flag) => {
      const decision = flag.flag_event[0];
      return {
        id: flag.id,
        status: flag.status as FlagStatus,
        source: flag.source as FlagSource,
        explanation: flag.explanation,
        createdAt: flag.created_at,
        decision: decision
          ? {
              status: decision.to_status as FlagStatus,
              actorName: decision.app_user?.name ?? null,
              reason: decision.reason,
              occurredAt: decision.occurred_at,
            }
          : null,
      };
    });
  }

  async findProjectResults(projectId: string): Promise<ProjectResults | null> {
    const run = await this.prisma.analysis_run.findFirst({
      where: { project_id: projectId, status: 'SUCCEEDED' },
      orderBy: { finished_at: 'desc' },
    });
    if (!run) return null;
    const [groups, excluded, scores, values] = await Promise.all([
      this.prisma.group_result.findMany({ where: { analysis_run_id: run.id } }),
      this.prisma.group_excluded_indicator.findMany({
        where: { analysis_run_id: run.id },
        orderBy: { indicator_code: 'asc' },
      }),
      this.prisma.member_score.findMany({ where: { analysis_run_id: run.id } }),
      this.prisma.indicator_value.findMany({ where: { analysis_run_id: run.id } }),
    ]);
    const results: ProjectResults = {
      run: {
        id: run.id,
        finishedAt: run.finished_at ?? run.started_at,
        mode: run.mode as AnalysisMode,
      },
      groups: new Map(
        groups.map((g) => [
          g.group_id,
          {
            label: (g.label ?? null) as GroupLabel | null,
            excludedIndicators: excluded
              .filter((e) => e.group_id === g.group_id)
              .map((e) => e.indicator_code as IndicatorCode),
          },
        ]),
      ),
      members: new Map(),
    };
    const memberOf = (memberId: string) => {
      let member = results.members.get(memberId);
      if (!member) {
        member = { contributionScore: null, indicators: {} };
        results.members.set(memberId, member);
      }
      return member;
    };
    for (const s of scores)
      memberOf(s.group_member_id).contributionScore = Number(s.contribution_score);
    for (const v of values) {
      memberOf(v.group_member_id).indicators[v.indicator_code as IndicatorCode] = Number(v.value);
    }
    return results;
  }

  async listCurrentFlags(projectId: string): Promise<Map<string, ReportFlag>> {
    const flags = await this.prisma.contribution_flag.findMany({
      where: {
        status: { not: 'AUTO_CLOSED' },
        group_member: { student_group: { project_id: projectId } },
      },
      orderBy: { created_at: 'desc' },
      select: { id: true, group_member_id: true, status: true, source: true },
    });
    const current = new Map<string, ReportFlag>();
    for (const flag of flags) {
      if (current.has(flag.group_member_id)) continue;
      current.set(flag.group_member_id, {
        id: flag.id,
        status: flag.status as FlagStatus,
        source: flag.source as FlagSource,
      });
    }
    return current;
  }

  // A run still RUNNING at startup died with the previous process and would block the Project forever.
  async failInterruptedRuns(): Promise<number> {
    const { count } = await this.prisma.analysis_run.updateMany({
      where: { status: 'RUNNING' },
      data: { status: 'FAILED', error: 'Server restarted during the run', finished_at: new Date() },
    });
    return count;
  }
}
