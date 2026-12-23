import { AppError } from '../../../common/http/errors.js';
import type { DomainEvent } from '../../../common/event/DomainEvent.js';
import { FlagDataChangedEvent } from '../../../common/event/FlagDataChangedEvent.js';
import { FlagRaisedEvent } from '../../../common/event/FlagRaisedEvent.js';
import type { IAnomalyDetector } from '../../../subsystem/anomaly/IAnomalyDetector.js';
import type { IGitDataQuery } from '../../git/service/GitDataQuery.js';
import type { IPeerReviewQuery } from '../../peerreview/service/PeerReviewQuery.js';
import type {
  IGroupService,
  ProjectRoster,
  ReportRoster,
} from '../../project/service/GroupService.js';
import type { IProjectService } from '../../project/service/ProjectService.js';
import type { ITaskQuery } from '../../task/service/TaskQuery.js';
import type { AnalysisRun, AnalysisTrigger } from '../domain/AnalysisRun.js';
import type { MemberReport } from '../domain/MemberReport.js';
import type {
  GroupActivity,
  GroupReport,
  MyReport,
  ProjectReport,
  ProjectResults,
  ReportFlag,
  ReportGroup,
} from '../domain/Report.js';
import { runAnalysis } from '../engine/analysisEngine.js';
import type { IAnalysisRepository } from '../repository/AnalysisRepository.js';
import { buildGroupActivity } from './analysisInput.js';
import { countActivityPerDay, dayInVietnam } from './reportActivity.js';

export interface IContributionAnalysisService {
  runAnalysis(
    projectId: string,
    trigger: AnalysisTrigger,
    triggeredBy?: string,
  ): Promise<AnalysisRun>;
  getRun(runId: string, viewerId: string): Promise<AnalysisRun>;
  getMemberReport(groupId: string, memberId: string, viewerId: string): Promise<MemberReport>;
  getReport(projectId: string, viewerId: string): Promise<ProjectReport>;
  getGroupReport(groupId: string, viewerId: string): Promise<GroupReport>;
  getActivity(
    groupId: string,
    viewerId: string,
    range: { from?: string; to?: string },
  ): Promise<GroupActivity>;
  listMyReports(userId: string): Promise<MyReport[]>;
}

export const REPORT_NOTICE = 'A flag is a request for review, not a conclusion';
export const NO_ANALYSIS_YET = 'No analysis has succeeded for this Project yet';
const MAX_ACTIVITY_DAYS = 400;

export interface IAnalysisEventPublisher {
  publishAsync(event: DomainEvent): Promise<void>;
}

export class ContributionAnalysisService implements IContributionAnalysisService {
  constructor(
    private readonly runs: IAnalysisRepository,
    private readonly groups: Pick<
      IGroupService,
      'getRoster' | 'getMemberProfile' | 'getReportRoster' | 'getGroupAccess' | 'listMyGroups'
    >,
    private readonly projects: Pick<IProjectService, 'getConfig'>,
    private readonly tasks: ITaskQuery,
    private readonly git: Pick<IGitDataQuery, 'getCommits' | 'getReviews' | 'getMemberActivity'>,
    private readonly peerReviews: IPeerReviewQuery,
    private readonly detector: IAnomalyDetector,
    private readonly events: IAnalysisEventPublisher,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async runAnalysis(
    projectId: string,
    trigger: AnalysisTrigger,
    triggeredBy?: string,
  ): Promise<AnalysisRun> {
    const roster = await this.groups.getRoster(projectId);
    if (!roster) throw new AppError('NOT_FOUND', 'Project not found');
    if (trigger === 'MANUAL') this.assertInstructor(roster, triggeredBy);
    if (roster.status === 'CLOSED') {
      throw new AppError('CONFLICT', 'The Project is closed', { reason: 'PROJECT_CLOSED' });
    }

    const run = await this.runs.startRun(projectId, trigger, triggeredBy ?? null);
    // ponytail: runs on the request process, no worker thread or 60 s timeout (issue #143 out of scope).
    void this.execute(run, roster);
    return run;
  }

  async getRun(runId: string, viewerId: string): Promise<AnalysisRun> {
    const run = await this.runs.findRun(runId);
    if (!run) throw new AppError('NOT_FOUND', 'Analysis run not found');
    const roster = await this.groups.getRoster(run.projectId);
    if (!roster) throw new AppError('NOT_FOUND', 'Analysis run not found');
    this.assertInstructor(roster, viewerId);
    return run;
  }

  async getMemberReport(
    groupId: string,
    memberId: string,
    viewerId: string,
  ): Promise<MemberReport> {
    const student = await this.groups.getMemberProfile(memberId);
    const roster = student && (await this.groups.getRoster(student.projectId));
    if (!student || student.groupId !== groupId || !roster) {
      throw new AppError('NOT_FOUND', 'Member not found');
    }
    const isInstructor = roster.instructorUserIds.includes(viewerId);
    // BR-29, NFR-12: a Group Leader or another member never sees this report.
    if (!isInstructor && viewerId !== student.userId) {
      const related = roster.groups.some((g) => g.members.some((m) => m.userId === viewerId));
      if (!related) throw new AppError('NOT_FOUND', 'Member not found');
      throw new AppError('FORBIDDEN', 'Only an Instructor or the Student may view this report');
    }

    const [config, result, flags, peerReviews, tasks, git] = await Promise.all([
      this.projects.getConfig(student.projectId),
      this.runs.findMemberResult(student.projectId, groupId, memberId),
      this.runs.listMemberFlags(memberId),
      isInstructor ? this.peerReviews.getReceivedReviews(memberId) : Promise.resolve(null),
      this.tasks.getMemberTasks(groupId, memberId),
      this.git.getMemberActivity(groupId, student.userId),
    ]);
    return {
      student,
      analysisRun: result?.run ?? null,
      notice: REPORT_NOTICE,
      flagThresholdK: config.flagThresholdK,
      groupLabel: result?.groupLabel ?? null,
      excludedIndicators: result?.excludedIndicators ?? [],
      contributionScore: result?.contributionScore ?? null,
      indicators: result?.indicators ?? {},
      // The reason of a decision is the Instructor's own note, as in FlagReviewService.getFlag.
      flags: isInstructor
        ? flags
        : flags.map((f) => ({ ...f, decision: f.decision && { ...f.decision, reason: null } })),
      peerReviews,
      sources: { tasks, ...git },
    };
  }

  // NFR-01: every report reads the stored results of the latest SUCCEEDED run, never GitHub or the model.
  async getReport(projectId: string, viewerId: string): Promise<ProjectReport> {
    const roster = await this.groups.getReportRoster(projectId);
    if (!roster) throw new AppError('NOT_FOUND', 'Project not found');
    if (!roster.instructorUserIds.includes(viewerId)) {
      const related = roster.groups.some((g) => g.members.some((m) => m.userId === viewerId));
      if (!related) throw new AppError('NOT_FOUND', 'Project not found');
      throw new AppError('FORBIDDEN', 'Only a Project Instructor may view the Project report');
    }
    const [config, results, flags] = await this.loadResults(projectId);
    return {
      ...this.header(results, config.flagThresholdK),
      groups: roster.groups.map((g) => this.reportGroup(g, results, flags)),
    };
  }

  async getGroupReport(groupId: string, viewerId: string): Promise<GroupReport> {
    const access = await this.groups.getGroupAccess(groupId, viewerId);
    const roster = access && (await this.groups.getReportRoster(access.projectId));
    const group = roster?.groups.find((g) => g.groupId === groupId);
    if (!access || !roster || !group) throw new AppError('NOT_FOUND', 'Group not found');
    if (access.role === 'MEMBER') {
      throw new AppError(
        'FORBIDDEN',
        'Only an Instructor or the Group Leader may view this report',
      );
    }
    const [config, results, flags] = await this.loadResults(roster.projectId);
    const report = this.reportGroup(group, results, flags);
    if (access.role === 'LEADER') {
      // BR-29, NFR-12: the Leader sees only the objective Indicators I1–I5 of the others.
      report.members = report.members.map((m) => {
        if (group.members.some((g) => g.memberId === m.memberId && g.userId === viewerId)) return m;
        const objective = Object.fromEntries(
          Object.entries(m.indicators).filter(([code]) => code !== 'I6'),
        );
        return {
          ...m,
          studentCode: null,
          indicators: objective,
          contributionScore: null,
          flag: null,
        };
      });
    }
    return {
      ...this.header(results, config.flagThresholdK),
      ...report,
      projectId: roster.projectId,
      projectName: roster.projectName,
    };
  }

  async getActivity(
    groupId: string,
    viewerId: string,
    range: { from?: string; to?: string },
  ): Promise<GroupActivity> {
    const access = await this.groups.getGroupAccess(groupId, viewerId);
    const period = access && (await this.groups.getReportRoster(access.projectId));
    if (!access || !period) throw new AppError('NOT_FOUND', 'Group not found');
    const today = dayInVietnam(this.now());
    const end = dayInVietnam(period.endDate);
    const from = range.from ?? dayInVietnam(period.startDate);
    const to = range.to ?? (today < end ? today : end);
    // A Project created ahead of term has no activity yet; the default range must not fail the page.
    if (!range.from && !range.to && to < from) return { from, to: from, days: [] };
    const days = (Date.parse(to) - Date.parse(from)) / 86_400_000 + 1;
    if (days < 1 || days > MAX_ACTIVITY_DAYS) {
      throw new AppError(
        'VALIDATION_ERROR',
        `from must not be after to, and the range is at most ${MAX_ACTIVITY_DAYS} days`,
      );
    }
    const [tasks, commits, reviews] = await Promise.all([
      this.tasks.getTasksForAnalysis(access.projectId),
      this.git.getCommits(access.projectId),
      this.git.getReviews(access.projectId),
    ]);
    return {
      from,
      to,
      days: countActivityPerDay({
        from,
        to,
        // BR-26: merge commits are not work.
        commitDays: commits.filter((c) => c.groupId === groupId && !c.isMerge).map((c) => c.day),
        taskDoneDays: tasks
          .filter((t) => t.groupId === groupId && t.status === 'DONE' && t.doneAt)
          .map((t) => dayInVietnam(t.doneAt!)),
        reviewDays: reviews.filter((r) => r.groupId === groupId).map((r) => r.day),
      }),
    };
  }

  async listMyReports(userId: string): Promise<MyReport[]> {
    const groups = await this.groups.listMyGroups(userId);
    const projectIds = [...new Set(groups.map((g) => g.projectId))];
    const rosters = await Promise.all(projectIds.map((p) => this.groups.getReportRoster(p)));
    return rosters.flatMap((roster) =>
      (roster?.groups ?? []).flatMap((g) =>
        g.members
          .filter((m) => m.userId === userId && m.status === 'ACTIVE')
          .map((m) => ({
            projectId: roster!.projectId,
            projectName: roster!.projectName,
            groupId: g.groupId,
            groupName: g.name,
            memberId: m.memberId,
            isLeader: m.isLeader,
          })),
      ),
    );
  }

  private loadResults(projectId: string) {
    return Promise.all([
      this.projects.getConfig(projectId),
      this.runs.findProjectResults(projectId),
      this.runs.listCurrentFlags(projectId),
    ]);
  }

  private header(results: ProjectResults | null, flagThresholdK: number) {
    return {
      analysisRun: results?.run ?? null,
      notice: REPORT_NOTICE,
      missingData: results ? [] : [NO_ANALYSIS_YET],
      flagThresholdK,
    };
  }

  // A member who left is out of the Fair Share (BR-24), so the report lists active members only.
  private reportGroup(
    group: ReportRoster['groups'][number],
    results: ProjectResults | null,
    flags: Map<string, ReportFlag>,
  ): ReportGroup {
    const stored = results?.groups.get(group.groupId);
    return {
      groupId: group.groupId,
      name: group.name,
      label: stored?.label ?? null,
      excludedIndicators: stored?.excludedIndicators ?? [],
      members: group.members
        .filter((m) => m.status === 'ACTIVE')
        .map((m) => {
          const values = results?.members.get(m.memberId);
          return {
            memberId: m.memberId,
            name: m.name,
            studentCode: m.studentCode,
            isLeader: m.isLeader,
            contributionScore: values?.contributionScore ?? null,
            indicators: values?.indicators ?? {},
            flag: flags.get(m.memberId) ?? null,
          };
        }),
    };
  }

  private assertInstructor(roster: ProjectRoster, userId: string | undefined): void {
    if (userId && roster.instructorUserIds.includes(userId)) return;
    const related = roster.groups.some((g) => g.members.some((m) => m.userId === userId));
    if (!related) throw new AppError('NOT_FOUND', 'Project not found');
    throw new AppError('FORBIDDEN', 'Only a Project Instructor may run an analysis');
  }

  private async execute(run: AnalysisRun, roster: ProjectRoster): Promise<void> {
    let saved;
    try {
      const [config, tasks, commits, reviews, ratings, existingFlags] = await Promise.all([
        this.projects.getConfig(run.projectId),
        this.tasks.getTasksForAnalysis(run.projectId),
        this.git.getCommits(run.projectId),
        this.git.getReviews(run.projectId),
        this.peerReviews.getClosedRoundRatings(run.projectId),
        this.runs.loadExistingFlags(run.projectId),
      ]);
      const now = this.now();
      const output = runAnalysis(
        {
          now,
          projectStart: roster.startDate,
          config: {
            k: config.flagThresholdK,
            warmUpWeeks: config.warmUpWeeks,
            minTaskDone: config.minTaskDone,
          },
          weights: config.weights,
          groups: buildGroupActivity({ roster, tasks, commits, reviews, ratings, now }),
          existingFlags,
        },
        this.detector,
      );
      saved = await this.runs.saveRun(run.id, run.projectId, output);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await this.runs.failRun(run.id, message).catch(console.error);
      return;
    }

    const to = roster.instructorUserIds;
    if (saved.newFlags > 0) {
      await this.events.publishAsync(new FlagRaisedEvent(run.projectId, saved.newFlags, to));
    }
    if (saved.dataChangedFlags > 0) {
      await this.events.publishAsync(
        new FlagDataChangedEvent(run.projectId, saved.dataChangedFlags, to),
      );
    }
  }
}
