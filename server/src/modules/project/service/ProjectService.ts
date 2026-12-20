import { AppError } from '../../../common/http/errors.js';
import {
  autoCloseCutoff,
  DEFAULT_SETTINGS,
  JoinCodeTakenError,
  sortForList,
  type IndicatorWeights,
  type ProjectChange,
  type ProjectConfig,
  type ProjectDetail,
} from '../domain/ProjectConfig.js';
import type { IProjectRepository } from '../repository/ProjectRepository.js';
import type { CoInstructor } from '../domain/co-instructor.js';
import type { ICoInstructorService } from './co-instructor.service.js';
import type { IJoinCodeGenerator } from './JoinCodeGenerator.js';

export type { IndicatorWeights, ProjectChange, ProjectConfig, ProjectDetail };

export type CreateProjectInput = {
  name: string;
  term: string;
  courseCode: string;
  classCode: string;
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
  joinByCode(studentId: string, joinCode: string): Promise<ProjectDetail>;
  updateProject(
    instructorId: string,
    projectId: string,
    change: ProjectChange,
  ): Promise<ProjectDetail>;
  listForUser(userId: string): Promise<ProjectDetail[]>;
  /** `instructors` is filled only for an Instructor of the Project. */
  getProject(
    userId: string,
    projectId: string,
  ): Promise<ProjectDetail & { instructors?: CoInstructor[] }>;
  addInstructor(actorId: string, projectId: string, email: string): Promise<CoInstructor>;
  removeInstructor(actorId: string, projectId: string, userId: string): Promise<void>;
  getConfig(projectId: string): Promise<ProjectConfig>;
  closeProject(instructorId: string, projectId: string): Promise<ProjectDetail>;
  /** The old code stops working at once. */
  regenerateJoinCode(instructorId: string, projectId: string): Promise<ProjectDetail>;
  deleteProject(instructorId: string, projectId: string, confirmationName: string): Promise<void>;
  /** BR-33: closes Projects past the 30-day grace period. @returns how many were closed */
  closeExpiredProjects(): Promise<number>;
}

// spec/07-api.md → Errors: a Project the caller may not know about is reported as missing.
const projectNotFound = () => new AppError('NOT_FOUND', 'Project not found');

// A collision among 36^8 codes is rare; a few retries make a failure practically impossible.
const JOIN_CODE_ATTEMPTS = 5;

export class ProjectService implements IProjectService {
  constructor(
    private readonly projects: IProjectRepository,
    private readonly joinCodes: IJoinCodeGenerator,
    private readonly coInstructors: ICoInstructorService,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async createProject(instructorId: string, input: CreateProjectInput): Promise<ProjectDetail> {
    const d = DEFAULT_SETTINGS;
    const settings = {
      name: input.name,
      term: input.term,
      courseCode: input.courseCode,
      classCode: input.classCode,
      startDate: input.startDate,
      endDate: input.endDate,
      minGroupSize: input.minGroupSize ?? d.minGroupSize,
      maxGroupSize: input.maxGroupSize ?? d.maxGroupSize,
      flagThresholdK: input.flagThresholdK ?? d.flagThresholdK,
      warmUpWeeks: input.warmUpWeeks ?? d.warmUpWeeks,
      weights: input.weights ?? d.weights,
    };
    return this.withNewJoinCode((joinCode) =>
      this.projects.create({ ...settings, joinCode, instructorId }),
    );
  }

  async regenerateJoinCode(instructorId: string, projectId: string): Promise<ProjectDetail> {
    const project = await this.projects.findById(projectId);
    if (!project || !(await this.projects.isInstructor(projectId, instructorId))) {
      throw projectNotFound();
    }
    if (project.status === 'CLOSED') {
      throw new AppError('CONFLICT', 'The Project is closed', { reason: 'PROJECT_CLOSED' });
    }
    return this.withNewJoinCode((code) => this.projects.setJoinCode(projectId, code));
  }

  private async withNewJoinCode(
    save: (joinCode: string) => Promise<ProjectDetail>,
  ): Promise<ProjectDetail> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await save(this.joinCodes.next());
      } catch (err) {
        if (!(err instanceof JoinCodeTakenError) || attempt >= JOIN_CODE_ATTEMPTS) throw err;
      }
    }
  }

  async joinByCode(studentId: string, joinCode: string): Promise<ProjectDetail> {
    const project = await this.projects.findByJoinCode(joinCode.trim().toUpperCase());
    if (!project) throw projectNotFound();
    if (project.status === 'CLOSED') {
      throw new AppError('CONFLICT', 'The Project is closed', { reason: 'PROJECT_CLOSED' });
    }
    if (!(await this.projects.addMember(project.id, studentId))) {
      throw new AppError('CONFLICT', 'Already a member of this Project', {
        reason: 'ALREADY_MEMBER',
      });
    }
    return project;
  }

  async updateProject(
    instructorId: string,
    projectId: string,
    change: ProjectChange,
  ): Promise<ProjectDetail> {
    const project = await this.projects.findById(projectId);
    if (!project || !(await this.projects.isInstructor(projectId, instructorId))) {
      throw projectNotFound();
    }
    // BR-27, BR-33: a closed Project is read-only, its end date included.
    if (project.status === 'CLOSED') {
      throw new AppError('CONFLICT', 'The Project is closed', { reason: 'PROJECT_CLOSED' });
    }
    if (change.endDate && change.endDate <= project.startDate) {
      throw new AppError('VALIDATION_ERROR', 'End date must be after start date', {
        fields: [{ path: ['endDate'], message: 'End date must be after start date' }],
      });
    }
    return this.projects.updateSettings(projectId, change);
  }

  async listForUser(userId: string): Promise<ProjectDetail[]> {
    return sortForList(await this.projects.listForUser(userId));
  }

  // Idempotent: only ACTIVE Projects are touched, so running it again changes nothing.
  closeExpiredProjects(): Promise<number> {
    return this.projects.closeEndedBefore(autoCloseCutoff(this.now()));
  }

  async getProject(
    userId: string,
    projectId: string,
  ): Promise<ProjectDetail & { instructors?: CoInstructor[] }> {
    const project = await this.projects.findById(projectId);
    if (!project) throw projectNotFound();
    if (await this.projects.isInstructor(projectId, userId)) {
      return { ...project, instructors: await this.coInstructors.list(projectId) };
    }
    if (!(await this.projects.isProjectMember(projectId, userId))) throw projectNotFound();
    return project;
  }

  addInstructor(actorId: string, projectId: string, email: string): Promise<CoInstructor> {
    return this.coInstructors.add(actorId, projectId, email);
  }

  removeInstructor(actorId: string, projectId: string, userId: string): Promise<void> {
    return this.coInstructors.remove(actorId, projectId, userId);
  }

  async getConfig(projectId: string): Promise<ProjectConfig> {
    const config = await this.projects.findConfig(projectId);
    if (!config) throw projectNotFound();
    return config;
  }

  async closeProject(instructorId: string, projectId: string): Promise<ProjectDetail> {
    const project = await this.projects.findById(projectId);
    if (!project) throw projectNotFound();
    if (!(await this.projects.isInstructor(projectId, instructorId))) {
      throw new AppError('FORBIDDEN', 'Only an Instructor of this Project can close it');
    }
    if (project.status === 'CLOSED') {
      throw new AppError('CONFLICT', 'The Project is already closed', {
        reason: 'PROJECT_ALREADY_CLOSED',
      });
    }
    return this.projects.closeProject(projectId);
  }

  async deleteProject(
    instructorId: string,
    projectId: string,
    confirmationName: string,
  ): Promise<void> {
    const project = await this.projects.findById(projectId);
    if (!project) throw projectNotFound();
    if (!(await this.projects.isInstructor(projectId, instructorId))) {
      throw new AppError('FORBIDDEN', 'Only an Instructor of this Project can delete it');
    }
    if (confirmationName !== project.name) {
      throw new AppError(
        'VALIDATION_ERROR',
        'The confirmation name must exactly match the Project name',
        {
          fields: [
            {
              path: ['confirmationName'],
              message: 'Confirmation name must exactly match the Project name',
            },
          ],
        },
      );
    }
    if (!(await this.projects.deleteProject(projectId))) throw projectNotFound();
  }
}
