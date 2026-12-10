import {
  JoinCodeTakenError,
  type AnalysisSettingsChange,
  type NewProject,
  type ProjectConfig,
  type ProjectDetail,
} from '../domain/ProjectConfig.js';
import type { IProjectRepository } from '../repository/ProjectRepository.js';
import type { IJoinCodeGenerator } from '../service/JoinCodeGenerator.js';

export type StoredProject = ProjectDetail & { instructorIds: string[] };

export class InMemoryProjectRepository implements IProjectRepository {
  readonly rows: StoredProject[] = [];

  async create({ instructorId, ...project }: NewProject): Promise<ProjectDetail> {
    if (this.rows.some((r) => r.joinCode === project.joinCode)) {
      throw new JoinCodeTakenError(project.joinCode);
    }
    const row: StoredProject = {
      ...project,
      weights: { ...project.weights },
      id: `00000000-0000-4000-8000-${String(this.rows.length + 1).padStart(12, '0')}`,
      status: 'ACTIVE',
      groupingLocked: false,
      instructorIds: [instructorId],
    };
    this.rows.push(row);
    return toDetail(row);
  }

  async findById(projectId: string): Promise<ProjectDetail | null> {
    const row = this.rows.find((r) => r.id === projectId);
    return row ? toDetail(row) : null;
  }

  async isInstructor(projectId: string, userId: string): Promise<boolean> {
    return this.rows.some((r) => r.id === projectId && r.instructorIds.includes(userId));
  }

  async updateAnalysisSettings(
    projectId: string,
    change: AnalysisSettingsChange,
  ): Promise<ProjectDetail> {
    const row = this.get(projectId);
    if (change.weights) row.weights = { ...change.weights };
    if (change.flagThresholdK !== undefined) row.flagThresholdK = change.flagThresholdK;
    return toDetail(row);
  }

  async findConfig(projectId: string): Promise<ProjectConfig | null> {
    const row = this.rows.find((r) => r.id === projectId);
    return row
      ? {
          weights: { ...row.weights },
          flagThresholdK: row.flagThresholdK,
          warmUpWeeks: row.warmUpWeeks,
          minTaskDone: 5,
        }
      : null;
  }

  get(projectId: string): StoredProject {
    const row = this.rows.find((r) => r.id === projectId);
    if (!row) throw new Error(`no project ${projectId}`);
    return row;
  }
}

const toDetail = ({ instructorIds: _, ...detail }: StoredProject): ProjectDetail => ({
  ...detail,
  weights: { ...detail.weights },
});

export class SequenceJoinCodes implements IJoinCodeGenerator {
  constructor(private readonly codes: string[]) {}

  next(): string {
    const code = this.codes.shift();
    if (!code) throw new Error('no more Join Codes');
    return code;
  }
}
