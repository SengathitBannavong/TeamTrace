import { AppError } from '../../../common/http/errors.js';
import type { IUserService } from '../../identity/service/UserService.js';
import type { IProjectRepository } from '../repository/ProjectRepository.js';
import type { ICoInstructorRepository } from '../repository/co-instructor.repository.js';
import type { CoInstructor } from '../domain/co-instructor.js';

export interface ICoInstructorService {
  list(projectId: string): Promise<CoInstructor[]>;
  add(actorId: string, projectId: string, email: string): Promise<CoInstructor>;
  remove(actorId: string, projectId: string, userId: string): Promise<void>;
}

const projectNotFound = () => new AppError('NOT_FOUND', 'Project not found');
const alreadyAssigned = () =>
  new AppError('CONFLICT', 'Instructor is already assigned to this Project', {
    reason: 'ALREADY_PROJECT_INSTRUCTOR',
  });

export class CoInstructorService implements ICoInstructorService {
  constructor(
    private readonly projects: Pick<IProjectRepository, 'findById' | 'isInstructor'>,
    private readonly assignments: ICoInstructorRepository,
    private readonly users: Pick<IUserService, 'findByEmail'>,
  ) {}

  list(projectId: string): Promise<CoInstructor[]> {
    return this.assignments.list(projectId);
  }

  async add(actorId: string, projectId: string, email: string): Promise<CoInstructor> {
    await this.assertCanManage(actorId, projectId);

    const user = await this.users.findByEmail(email);
    if (!user) throw new AppError('NOT_FOUND', 'User not found');
    if (user.role !== 'INSTRUCTOR') {
      throw new AppError('VALIDATION_ERROR', 'Only Instructor accounts can be added', {
        fields: [{ path: ['email'], message: 'User must have the Instructor role' }],
      });
    }

    const result = await this.assignments.add(projectId, user.id);
    if (result === 'ALREADY_ASSIGNED') throw alreadyAssigned();
    if (result === 'NOT_FOUND') throw new AppError('NOT_FOUND', 'User not found');

    return { id: user.id, name: user.name, email: user.email };
  }

  async remove(actorId: string, projectId: string, userId: string): Promise<void> {
    await this.assertCanManage(actorId, projectId);

    const result = await this.assignments.remove(projectId, userId);
    if (result === 'NOT_FOUND') {
      throw new AppError('NOT_FOUND', 'Instructor is not assigned to this Project');
    }
    if (result === 'LAST_INSTRUCTOR') {
      throw new AppError('CONFLICT', 'The last Instructor cannot be removed', {
        reason: 'LAST_INSTRUCTOR',
      });
    }
  }

  private async assertCanManage(actorId: string, projectId: string): Promise<void> {
    const project = await this.projects.findById(projectId);
    if (!project || !(await this.projects.isInstructor(projectId, actorId))) {
      throw projectNotFound();
    }
    if (project.status !== 'ACTIVE') {
      throw new AppError('CONFLICT', 'The Project is closed', { reason: 'PROJECT_CLOSED' });
    }
  }
}
