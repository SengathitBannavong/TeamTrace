import { AppError } from '../../../common/http/errors.js';
import type { DomainEvent } from '../../../common/event/DomainEvent.js';
import { FlagDataChangedEvent } from '../../../common/event/FlagDataChangedEvent.js';
import { FlagRaisedEvent } from '../../../common/event/FlagRaisedEvent.js';
import type { IAnomalyDetector } from '../../../subsystem/anomaly/IAnomalyDetector.js';
import type { IGitDataQuery } from '../../git/service/GitDataQuery.js';
import type { IPeerReviewQuery } from '../../peerreview/service/PeerReviewQuery.js';
import type { IGroupService, ProjectRoster } from '../../project/service/GroupService.js';
import type { IProjectService } from '../../project/service/ProjectService.js';
import type { ITaskQuery } from '../../task/service/TaskQuery.js';
import type { AnalysisRun, AnalysisTrigger } from '../domain/AnalysisRun.js';
import { runAnalysis } from '../engine/analysisEngine.js';
import type { IAnalysisRepository } from '../repository/AnalysisRepository.js';
import { buildGroupActivity } from './analysisInput.js';

export interface IContributionAnalysisService {
  runAnalysis(
    projectId: string,
    trigger: AnalysisTrigger,
    triggeredBy?: string,
  ): Promise<AnalysisRun>;
  getRun(runId: string, viewerId: string): Promise<AnalysisRun>;
}

export interface IAnalysisEventPublisher {
  publishAsync(event: DomainEvent): Promise<void>;
}

export class ContributionAnalysisService implements IContributionAnalysisService {
  constructor(
    private readonly runs: IAnalysisRepository,
    private readonly groups: Pick<IGroupService, 'getRoster'>,
    private readonly projects: Pick<IProjectService, 'getConfig'>,
    private readonly tasks: ITaskQuery,
    private readonly git: Pick<IGitDataQuery, 'getCommits' | 'getReviews'>,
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
