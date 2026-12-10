import {
  JoinCodeTakenError,
  type NewProject,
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
