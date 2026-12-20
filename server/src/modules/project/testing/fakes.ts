import {
  JoinCodeTakenError,
  type NewProject,
  type ProjectChange,
  type ProjectConfig,
  type ProjectDetail,
} from '../domain/ProjectConfig.js';
import type { IProjectRepository } from '../repository/ProjectRepository.js';
import type { ICoInstructorRepository } from '../repository/co-instructor.repository.js';
import type { IJoinCodeGenerator } from '../service/JoinCodeGenerator.js';

export type StoredProject = ProjectDetail & { instructorIds: string[]; memberIds: string[] };

export class InMemoryProjectRepository implements IProjectRepository, ICoInstructorRepository {
  readonly rows: StoredProject[] = [];
  readonly relatedRecordIds = new Set<string>();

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
      memberIds: [],
    };
    this.rows.push(row);
    return toDetail(row);
  }

  async findById(projectId: string): Promise<ProjectDetail | null> {
    const row = this.rows.find((r) => r.id === projectId);
    return row ? toDetail(row) : null;
  }

  async findByJoinCode(joinCode: string): Promise<ProjectDetail | null> {
    const row = this.rows.find((r) => r.joinCode === joinCode);
    return row ? toDetail(row) : null;
  }

  async listForUser(userId: string): Promise<ProjectDetail[]> {
    return this.rows
      .filter((r) => r.instructorIds.includes(userId) || r.memberIds.includes(userId))
      .map(toDetail);
  }

  async isInstructor(projectId: string, userId: string): Promise<boolean> {
    return this.rows.some((r) => r.id === projectId && r.instructorIds.includes(userId));
  }

  async isProjectMember(projectId: string, userId: string): Promise<boolean> {
    return this.rows.some((r) => r.id === projectId && r.memberIds.includes(userId));
  }

  async addMember(projectId: string, userId: string): Promise<boolean> {
    const { memberIds } = this.get(projectId);
    if (memberIds.includes(userId)) return false;
    memberIds.push(userId);
    return true;
  }

  async list(projectId: string) {
    return this.get(projectId).instructorIds.map((id) => ({
      id,
      name: `Instructor ${id}`,
      email: `${id}@uni.edu`,
    }));
  }

  async add(
    projectId: string,
    userId: string,
  ): Promise<'ADDED' | 'ALREADY_ASSIGNED' | 'NOT_FOUND'> {
    const row = this.rows.find((r) => r.id === projectId);
    if (!row) return 'NOT_FOUND';
    if (row.instructorIds.includes(userId)) return 'ALREADY_ASSIGNED';
    row.instructorIds.push(userId);
    return 'ADDED';
  }

  async remove(
    projectId: string,
    userId: string,
  ): Promise<'REMOVED' | 'NOT_FOUND' | 'LAST_INSTRUCTOR'> {
    const row = this.rows.find((r) => r.id === projectId);
    if (!row || !row.instructorIds.includes(userId)) return 'NOT_FOUND';
    if (row.instructorIds.length <= 1) return 'LAST_INSTRUCTOR';
    row.instructorIds = row.instructorIds.filter((id) => id !== userId);
    return 'REMOVED';
  }

  async updateSettings(projectId: string, change: ProjectChange): Promise<ProjectDetail> {
    const row = this.get(projectId);
    if (change.weights) row.weights = { ...change.weights };
    if (change.flagThresholdK !== undefined) row.flagThresholdK = change.flagThresholdK;
    if (change.term !== undefined) row.term = change.term;
    if (change.courseCode !== undefined) row.courseCode = change.courseCode;
    if (change.classCode !== undefined) row.classCode = change.classCode;
    if (change.endDate !== undefined) row.endDate = change.endDate;
    return toDetail(row);
  }

  async setJoinCode(projectId: string, joinCode: string): Promise<ProjectDetail> {
    if (this.rows.some((r) => r.joinCode === joinCode)) throw new JoinCodeTakenError(joinCode);
    const row = this.get(projectId);
    row.joinCode = joinCode;
    return toDetail(row);
  }

  async closeEndedBefore(cutoff: Date): Promise<number> {
    const due = this.rows.filter((r) => r.status === 'ACTIVE' && r.endDate < cutoff);
    for (const row of due) {
      row.status = 'CLOSED';
      row.groupingLocked = true;
    }
    return due.length;
  }

  async closeProject(projectId: string): Promise<ProjectDetail> {
    const row = this.get(projectId);
    row.status = 'CLOSED';
    row.groupingLocked = true;
    return toDetail(row);
  }

  async deleteProject(projectId: string): Promise<boolean> {
    const index = this.rows.findIndex((row) => row.id === projectId);
    if (index < 0) return false;
    this.rows.splice(index, 1);
    this.relatedRecordIds.clear();
    return true;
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

const toDetail = ({
  instructorIds: _,
  memberIds: __,
  ...detail
}: StoredProject): ProjectDetail => ({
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
