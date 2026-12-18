import { schedule } from 'node-cron';
import type { IProjectService } from '../../modules/project/service/ProjectService.js';

// BR-33: once a day, just after midnight in Vietnam, where the Project dates live.
export const PROJECT_CLOSE_CRON = '5 0 * * *';

export class ProjectCloseScheduler {
  constructor(
    private readonly projects: Pick<IProjectService, 'closeExpiredProjects'>,
    private readonly cronExpression: string = PROJECT_CLOSE_CRON,
  ) {}

  // Runs once at startup too, so a server that was down at midnight still closes on time.
  async start(): Promise<void> {
    await this.run();
    schedule(this.cronExpression, () => void this.run(), { timezone: 'Asia/Ho_Chi_Minh' });
  }

  private async run(): Promise<void> {
    try {
      const closed = await this.projects.closeExpiredProjects();
      if (closed > 0) console.log(`Closed ${closed} Project(s) past the 30-day grace period`);
    } catch (error) {
      console.error(error);
    }
  }
}
