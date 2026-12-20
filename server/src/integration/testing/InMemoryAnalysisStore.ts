import { randomUUID } from 'node:crypto';
import { AppError } from '../../common/http/errors.js';
import type {
  AnalysisRun,
  AnalysisTrigger,
  SavedRun,
} from '../../modules/analysis/domain/AnalysisRun.js';
import type {
  ExplanationRecord,
  FlagEventRecord,
  FlagRecord,
  MemberIndicators,
} from '../../modules/analysis/domain/Flag.js';
import type { MemberFlag, MemberResult } from '../../modules/analysis/domain/MemberReport.js';
import type { ProjectResults, ReportFlag } from '../../modules/analysis/domain/Report.js';
import type { AnalysisOutput } from '../../modules/analysis/engine/analysisEngine.js';
import type { ExistingFlag, FlagStatus } from '../../modules/analysis/engine/flagLifecycle.js';
import type { FlagRule } from '../../modules/analysis/engine/flagRules.js';
import type { AnalysisMode, FlagSource } from '../../modules/analysis/engine/flags.js';
import type { GroupLabel } from '../../modules/analysis/engine/groupLabels.js';
import { INDICATOR_CODES, type IndicatorCode } from '../../modules/analysis/engine/types.js';
import type { IAnalysisRepository } from '../../modules/analysis/repository/AnalysisRepository.js';
import type {
  FlagTransition,
  IFlagRepository,
} from '../../modules/analysis/repository/FlagRepository.js';

export type MemberInfo = {
  userId: string;
  name: string;
  groupId: string;
  groupName: string;
  projectId: string;
  status: 'ACTIVE' | 'LEFT';
};

type StoredRun = AnalysisRun & {
  trigger: AnalysisTrigger;
  triggeredBy: string | null;
  error: string | null;
};
export type StoredFlag = {
  id: string;
  memberId: string;
  status: FlagStatus;
  source: FlagSource;
  explanation: string;
  rules: FlagRule[];
  version: number;
  lastRunId: string;
  createdAt: Date;
};
export type StoredFlagEvent = {
  flagId: string;
  actorId: string | null;
  fromStatus: FlagStatus | null;
  toStatus: FlagStatus;
  reason: string | null;
  contributionScore: number | null;
  occurredAt: Date;
  indicators: { code: string; value: number }[];
};

const UNDECIDED: FlagStatus[] = ['OPEN', 'AWAITING_EXPLANATION'];
const DATA_CHANGED = 'DATA_CHANGED';

/**
 * PrismaAnalysisRepository + PrismaFlagRepository over arrays, keeping the constraints of
 * db/ddl.sql the services rely on: uq_analysis_run_running and uq_flag_undecided.
 */
export class InMemoryAnalysisStore implements IAnalysisRepository, IFlagRepository {
  readonly runs: StoredRun[] = [];
  readonly flags: StoredFlag[] = [];
  readonly events: StoredFlagEvent[] = [];
  readonly explanations: (ExplanationRecord & { flagId: string })[] = [];
  readonly groupResults: {
    runId: string;
    groupId: string;
    label: GroupLabel | null;
    excluded: IndicatorCode[];
  }[] = [];
  readonly memberScores: {
    runId: string;
    memberId: string;
    score: number;
    modelAnomaly: boolean | null;
  }[] = [];
  readonly indicatorValues: {
    runId: string;
    memberId: string;
    code: IndicatorCode;
    value: number;
  }[] = [];
  /** Set to make the next saveRun fail, as a database error would. */
  saveError: Error | null = null;

  constructor(
    private readonly memberOf: (memberId: string) => MemberInfo | null,
    private readonly userName: (userId: string) => string,
  ) {}

  async startRun(projectId: string, trigger: AnalysisTrigger, triggeredBy: string | null) {
    if (this.runs.some((r) => r.projectId === projectId && r.status === 'RUNNING')) {
      throw new AppError('ALREADY_RUNNING', 'An analysis is already running for this Project');
    }
    const run: StoredRun = {
      id: randomUUID(),
      projectId,
      status: 'RUNNING',
      mode: null,
      startedAt: new Date(),
      finishedAt: null,
      newFlags: 0,
      trigger,
      triggeredBy,
      error: null,
    };
    this.runs.push(run);
    return toRun(run);
  }

  async findRun(runId: string) {
    const run = this.runs.find((r) => r.id === runId);
    return run ? toRun(run) : null;
  }

  async loadExistingFlags(projectId: string): Promise<ExistingFlag[]> {
    return this.flagsOfProject(projectId).map((flag) => {
      const decision = this.eventsOf(flag.id)
        .filter((e) => e.actorId !== null && ['CONFIRMED', 'REJECTED'].includes(e.toStatus))
        .at(-1);
      return {
        flagId: flag.id,
        memberId: flag.memberId,
        status: flag.status,
        source: flag.source,
        rules: [...flag.rules],
        decidedScore: decision?.contributionScore ?? null,
      };
    });
  }

  async saveRun(runId: string, projectId: string, output: AnalysisOutput): Promise<SavedRun> {
    if (this.saveError) {
      const error = this.saveError;
      this.saveError = null;
      throw error;
    }
    const saved: SavedRun = { newFlags: 0, dataChangedFlags: 0 };
    const closeFlag = (flagId: string, reason: string | null) => {
      const flag = this.flags.find((f) => f.id === flagId && UNDECIDED.includes(f.status));
      if (!flag) return;
      this.addEvent(flagId, null, flag.status, 'AUTO_CLOSED', reason, null);
      flag.status = 'AUTO_CLOSED';
      flag.lastRunId = runId;
    };

    for (const flag of this.flagsOfProject(projectId)) {
      if (UNDECIDED.includes(flag.status) && this.memberOf(flag.memberId)?.status === 'LEFT') {
        closeFlag(flag.id, 'MEMBER_LEFT');
      }
    }

    for (const group of output.groups) {
      this.groupResults.push({
        runId,
        groupId: group.groupId,
        label: group.label,
        excluded: [...group.scores.dropped],
      });
      for (const [memberId, score] of group.scores.scores) {
        if (score === null) continue;
        this.memberScores.push({
          runId,
          memberId,
          score,
          modelAnomaly: output.modelAnomaly.get(memberId) ?? null,
        });
        const values = group.indicators.members.get(memberId);
        for (const code of INDICATOR_CODES) {
          const value = values?.[code];
          if (value != null) this.indicatorValues.push({ runId, memberId, code, value });
        }
      }

      for (const action of group.actions) {
        if (action.type === 'CREATE') {
          this.assertNoUndecidedFlag(action.candidate.memberId);
          const flag: StoredFlag = {
            id: randomUUID(),
            memberId: action.candidate.memberId,
            status: 'OPEN',
            source: action.candidate.source,
            explanation: action.candidate.reasons.join('; '),
            rules: [...action.candidate.rules].sort(),
            version: 0,
            lastRunId: runId,
            createdAt: new Date(),
          };
          this.flags.push(flag);
          this.addEvent(flag.id, null, null, 'OPEN', null, action.score);
          saved.newFlags += 1;
        } else if (action.type === 'UPDATE') {
          const flag = this.flags.find(
            (f) => f.id === action.flagId && UNDECIDED.includes(f.status),
          );
          if (flag) {
            flag.source = action.candidate.source;
            flag.explanation = action.candidate.reasons.join('; ');
            flag.rules = [...action.candidate.rules].sort();
            flag.lastRunId = runId;
          }
        } else if (action.type === 'AUTO_CLOSE') {
          closeFlag(action.flagId, null);
        } else {
          const events = this.eventsOf(action.flagId);
          const decision = events
            .filter((e) => e.toStatus === 'CONFIRMED' && e.actorId !== null)
            .at(-1);
          const told = events.some(
            (e) => e.reason === DATA_CHANGED && (!decision || e.occurredAt > decision.occurredAt),
          );
          if (told) continue;
          this.addEvent(action.flagId, null, 'CONFIRMED', 'CONFIRMED', DATA_CHANGED, action.score);
          saved.dataChangedFlags += 1;
        }
      }
    }

    const run = this.runs.find((r) => r.id === runId)!;
    run.status = 'SUCCEEDED';
    run.mode = output.mode;
    run.finishedAt = new Date();
    run.newFlags = saved.newFlags;
    return saved;
  }

  async failRun(runId: string, error: string) {
    const run = this.runs.find((r) => r.id === runId)!;
    run.status = 'FAILED';
    run.error = error;
    run.finishedAt = new Date();
  }

  async failInterruptedRuns() {
    const running = this.runs.filter((r) => r.status === 'RUNNING');
    for (const run of running) await this.failRun(run.id, 'Server restarted during the run');
    return running.length;
  }

  async findMemberResult(
    projectId: string,
    groupId: string,
    memberId: string,
  ): Promise<MemberResult | null> {
    const run = this.latestSucceeded(projectId);
    if (!run) return null;
    const group = this.groupResults.find((g) => g.runId === run.id && g.groupId === groupId);
    const score = this.memberScores.find((s) => s.runId === run.id && s.memberId === memberId);
    return {
      run: summary(run),
      groupLabel: group?.label ?? null,
      excludedIndicators: [...(group?.excluded ?? [])].sort(),
      contributionScore: score?.score ?? null,
      indicators: Object.fromEntries(
        this.indicatorValues
          .filter((v) => v.runId === run.id && v.memberId === memberId)
          .map((v) => [v.code, v.value]),
      ),
    };
  }

  async listMemberFlags(memberId: string): Promise<MemberFlag[]> {
    return this.flags
      .filter((f) => f.memberId === memberId)
      .reverse()
      .map((flag) => {
        const decision = this.eventsOf(flag.id)
          .filter((e) => e.actorId !== null)
          .at(-1);
        return {
          id: flag.id,
          status: flag.status,
          source: flag.source,
          explanation: flag.explanation,
          createdAt: flag.createdAt,
          decision: decision
            ? {
                status: decision.toStatus,
                actorName: decision.actorId ? this.userName(decision.actorId) : null,
                reason: decision.reason,
                occurredAt: decision.occurredAt,
              }
            : null,
        };
      });
  }

  async findProjectResults(projectId: string): Promise<ProjectResults | null> {
    const run = this.latestSucceeded(projectId);
    if (!run) return null;
    const results: ProjectResults = {
      run: summary(run),
      groups: new Map(
        this.groupResults
          .filter((g) => g.runId === run.id)
          .map((g) => [g.groupId, { label: g.label, excludedIndicators: [...g.excluded].sort() }]),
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
    for (const s of this.memberScores.filter((s) => s.runId === run.id)) {
      memberOf(s.memberId).contributionScore = s.score;
    }
    for (const v of this.indicatorValues.filter((v) => v.runId === run.id)) {
      memberOf(v.memberId).indicators[v.code] = v.value;
    }
    return results;
  }

  async listCurrentFlags(projectId: string): Promise<Map<string, ReportFlag>> {
    const current = new Map<string, ReportFlag>();
    for (const flag of this.flagsOfProject(projectId).reverse()) {
      if (flag.status === 'AUTO_CLOSED' || current.has(flag.memberId)) continue;
      current.set(flag.memberId, { id: flag.id, status: flag.status, source: flag.source });
    }
    return current;
  }

  async listByProject(projectId: string, status?: FlagStatus) {
    return this.flagsOfProject(projectId)
      .filter((f) => !status || f.status === status)
      .reverse()
      .map((f) => this.toRecord(f));
  }

  async listByUser(userId: string) {
    return this.flags
      .filter((f) => this.memberOf(f.memberId)?.userId === userId)
      .reverse()
      .map((f) => this.toRecord(f));
  }

  async findById(flagId: string) {
    const flag = this.flags.find((f) => f.id === flagId);
    return flag ? this.toRecord(flag) : null;
  }

  async listEvents(flagId: string): Promise<FlagEventRecord[]> {
    return this.eventsOf(flagId).map((e) => ({
      fromStatus: e.fromStatus,
      toStatus: e.toStatus,
      actorName: e.actorId ? this.userName(e.actorId) : null,
      reason: e.reason,
      contributionScore: e.contributionScore,
      occurredAt: e.occurredAt,
    }));
  }

  async listExplanations(flagId: string): Promise<ExplanationRecord[]> {
    return this.explanations
      .filter((e) => e.flagId === flagId)
      .map(({ flagId: _flagId, ...e }) => e);
  }

  async latestIndicators(memberId: string): Promise<MemberIndicators> {
    const succeeded = new Set(this.runs.filter((r) => r.status === 'SUCCEEDED').map((r) => r.id));
    const score = this.memberScores
      .filter((s) => s.memberId === memberId && succeeded.has(s.runId))
      .at(-1);
    if (!score) return { score: null, values: [] };
    return {
      score: score.score,
      values: this.indicatorValues
        .filter((v) => v.runId === score.runId && v.memberId === memberId)
        .sort((a, b) => a.code.localeCompare(b.code))
        .map((v) => ({ code: v.code, value: v.value })),
    };
  }

  async transition(c: FlagTransition): Promise<boolean> {
    const flag = this.flags.find(
      (f) => f.id === c.flagId && f.version === c.version && f.status === c.from,
    );
    if (!flag) return false;
    if (UNDECIDED.includes(c.to) && !UNDECIDED.includes(c.from)) {
      this.assertNoUndecidedFlag(flag.memberId);
    }
    flag.status = c.to;
    flag.version += 1;
    this.addEvent(c.flagId, c.actorId, c.from, c.to, c.reason, c.score, c.indicators);
    return true;
  }

  async addExplanation(flagId: string, content: string, evidenceLink: string | null) {
    const explanation = { id: randomUUID(), content, evidenceLink, submittedAt: new Date() };
    this.explanations.push({ ...explanation, flagId });
    return explanation;
  }

  eventsOf(flagId: string): StoredFlagEvent[] {
    return this.events.filter((e) => e.flagId === flagId);
  }

  private addEvent(
    flagId: string,
    actorId: string | null,
    fromStatus: FlagStatus | null,
    toStatus: FlagStatus,
    reason: string | null,
    contributionScore: number | null,
    indicators: { code: string; value: number }[] = [],
  ) {
    this.events.push({
      flagId,
      actorId,
      fromStatus,
      toStatus,
      reason,
      contributionScore,
      occurredAt: new Date(),
      indicators: [...indicators],
    });
  }

  private assertNoUndecidedFlag(memberId: string) {
    if (this.flags.some((f) => f.memberId === memberId && UNDECIDED.includes(f.status))) {
      throw new AppError('INVALID_TRANSITION', 'The Student already has an open flag');
    }
  }

  private flagsOfProject(projectId: string): StoredFlag[] {
    return this.flags.filter((f) => this.memberOf(f.memberId)?.projectId === projectId);
  }

  private latestSucceeded(projectId: string): StoredRun | undefined {
    return this.runs.filter((r) => r.projectId === projectId && r.status === 'SUCCEEDED').at(-1);
  }

  private toRecord(flag: StoredFlag): FlagRecord {
    const member = this.memberOf(flag.memberId)!;
    const scored = this.eventsOf(flag.id)
      .filter((e) => e.contributionScore !== null)
      .at(-1);
    return {
      id: flag.id,
      memberId: flag.memberId,
      userId: member.userId,
      studentName: member.name,
      groupId: member.groupId,
      groupName: member.groupName,
      projectId: member.projectId,
      status: flag.status,
      source: flag.source,
      explanation: flag.explanation,
      contributionScore: scored?.contributionScore ?? null,
      version: flag.version,
      createdAt: flag.createdAt,
    };
  }
}

const toRun = ({ trigger: _t, triggeredBy: _b, error: _e, ...run }: StoredRun): AnalysisRun => ({
  ...run,
});

const summary = (run: StoredRun) => ({
  id: run.id,
  finishedAt: run.finishedAt ?? run.startedAt,
  mode: run.mode as AnalysisMode,
});
