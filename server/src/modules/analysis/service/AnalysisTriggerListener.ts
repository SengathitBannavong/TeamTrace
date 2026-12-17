import { AppError } from '../../../common/http/errors.js';
import type { EventBus } from '../../../common/event/EventBus.js';
import type { GitSyncCompletedEvent } from '../../../common/event/GitSyncCompletedEvent.js';
import type { IContributionAnalysisService } from './ContributionAnalysisService.js';

export class AnalysisTriggerListener {
  constructor(private readonly analysis: Pick<IContributionAnalysisService, 'runAnalysis'>) {}

  subscribe(events: Pick<EventBus, 'subscribeAsync'>): void {
    events.subscribeAsync<GitSyncCompletedEvent>('git.sync.completed', (event) =>
      this.handle(event.projectId),
    );
  }

  async handle(projectId: string): Promise<void> {
    try {
      await this.analysis.runAnalysis(projectId, 'SCHEDULED');
    } catch (error) {
      // A run already in progress or a closed Project is not a failure of the sync.
      if (error instanceof AppError) {
        if (error.code === 'ALREADY_RUNNING' || error.details.reason === 'PROJECT_CLOSED') return;
      }
      throw error;
    }
  }
}
