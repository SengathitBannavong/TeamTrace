import {
  DEFAULT_SETTINGS,
  JoinCodeTakenError,
  type IndicatorWeights,
  type ProjectDetail,
} from '../domain/ProjectConfig.js';
import type { IProjectRepository } from '../repository/ProjectRepository.js';
import type { IJoinCodeGenerator } from './JoinCodeGenerator.js';

export type { IndicatorWeights, ProjectDetail };

export type CreateProjectInput = {
  name: string;
  startDate: Date;
  endDate: Date;
  minGroupSize?: number;
  maxGroupSize?: number;
  flagThresholdK?: number;
  warmUpWeeks?: number;
  weights?: IndicatorWeights;
};

export interface IProjectService {
  createProject(instructorId: string, input: CreateProjectInput): Promise<ProjectDetail>;
}

// A collision among 36^8 codes is rare; a few retries make a failure practically impossible.
const JOIN_CODE_ATTEMPTS = 5;

export class ProjectService implements IProjectService {
  constructor(
    private readonly projects: IProjectRepository,
    private readonly joinCodes: IJoinCodeGenerator,
  ) {}

  async createProject(instructorId: string, input: CreateProjectInput): Promise<ProjectDetail> {
    const d = DEFAULT_SETTINGS;
    const settings = {
      name: input.name,
      startDate: input.startDate,
      endDate: input.endDate,
      minGroupSize: input.minGroupSize ?? d.minGroupSize,
      maxGroupSize: input.maxGroupSize ?? d.maxGroupSize,
      flagThresholdK: input.flagThresholdK ?? d.flagThresholdK,
      warmUpWeeks: input.warmUpWeeks ?? d.warmUpWeeks,
      weights: input.weights ?? d.weights,
    };
    for (let attempt = 1; ; attempt++) {
      try {
        return await this.projects.create({
          ...settings,
          joinCode: this.joinCodes.next(),
          instructorId,
        });
      } catch (err) {
        if (!(err instanceof JoinCodeTakenError) || attempt >= JOIN_CODE_ATTEMPTS) throw err;
      }
    }
  }
}
