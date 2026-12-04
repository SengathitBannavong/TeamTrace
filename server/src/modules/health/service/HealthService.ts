import type { HealthStatus } from '../domain/HealthStatus.js';
import type { IHealthRepository } from '../repository/HealthRepository.js';

/** What other modules (and the controller) may depend on. */
export interface IHealthService {
  check(): Promise<HealthStatus>;
}

export class HealthService implements IHealthService {
  constructor(private readonly repo: IHealthRepository) {}

  async check(): Promise<HealthStatus> {
    const up = await this.repo.databaseUp();
    return { status: up ? 'ok' : 'degraded', database: up ? 'up' : 'down' };
  }
}
