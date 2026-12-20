import { Prisma, type PrismaClient } from '../../../generated/prisma/client.js';
import {
  INDICATOR_CODES,
  JoinCodeTakenError,
  type IndicatorWeights,
  type NewProject,
  type ProjectChange,
  type ProjectConfig,
  type ProjectDetail,
  type ProjectStatus,
} from '../domain/ProjectConfig.js';

export interface IProjectRepository {
  /** @throws JoinCodeTakenError when the Join Code is already used by another Project */
  create(project: NewProject): Promise<ProjectDetail>;
  findById(projectId: string): Promise<ProjectDetail | null>;
  findByJoinCode(joinCode: string): Promise<ProjectDetail | null>;
  listForUser(userId: string): Promise<ProjectDetail[]>;
  isInstructor(projectId: string, userId: string): Promise<boolean>;
  isProjectMember(projectId: string, userId: string): Promise<boolean>;
  /** @returns false when the user is already a member */
  addMember(projectId: string, userId: string): Promise<boolean>;
  updateSettings(projectId: string, change: ProjectChange): Promise<ProjectDetail>;
  closeProject(projectId: string): Promise<ProjectDetail>;
  /** Closes every ACTIVE Project with end_date < cutoff; already closed ones are untouched. @returns how many closed */
  closeEndedBefore(cutoff: Date): Promise<number>;
  deleteProject(projectId: string): Promise<boolean>;
  /** @throws JoinCodeTakenError */
  setJoinCode(projectId: string, joinCode: string): Promise<ProjectDetail>;
  findConfig(projectId: string): Promise<ProjectConfig | null>;
}

const WITH_WEIGHTS = { project_indicator_weight: true } as const;
type ProjectRow = Prisma.projectGetPayload<{ include: typeof WITH_WEIGHTS }>;

const toWeights = (rows: ProjectRow['project_indicator_weight']) =>
  Object.fromEntries(rows.map((w) => [w.indicator_code, w.weight])) as IndicatorWeights;

const toDetail = (row: ProjectRow): ProjectDetail => ({
  id: row.id,
  name: row.name,
  term: row.term,
  courseCode: row.course_code,
  classCode: row.class_code,
  startDate: row.start_date,
  endDate: row.end_date,
  minGroupSize: row.min_group_size,
  maxGroupSize: row.max_group_size,
  flagThresholdK: Number(row.flag_threshold_k),
  warmUpWeeks: row.warm_up_weeks,
  joinCode: row.join_code,
  status: row.status as ProjectStatus,
  groupingLocked: row.grouping_locked,
  weights: toWeights(row.project_indicator_weight),
});

export class PrismaProjectRepository implements IProjectRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(project: NewProject): Promise<ProjectDetail> {
    try {
      const row = await this.prisma.project.create({
        data: {
          name: project.name,
          term: project.term,
          course_code: project.courseCode,
          class_code: project.classCode,
          start_date: project.startDate,
          end_date: project.endDate,
          min_group_size: project.minGroupSize,
          max_group_size: project.maxGroupSize,
          join_code: project.joinCode,
          flag_threshold_k: project.flagThresholdK,
          warm_up_weeks: project.warmUpWeeks,
          project_instructor: { create: { user_id: project.instructorId } },
          project_indicator_weight: {
            createMany: {
              data: INDICATOR_CODES.map((code) => ({
                indicator_code: code,
                weight: project.weights[code],
              })),
            },
          },
        },
        include: WITH_WEIGHTS,
      });
      return toDetail(row);
    } catch (err) {
      // join_code is the only UNIQUE column written here; the index is what keeps codes unique.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new JoinCodeTakenError(project.joinCode);
      }
      throw err;
    }
  }

  async findById(projectId: string): Promise<ProjectDetail | null> {
    const row = await this.prisma.project.findUnique({
      where: { id: projectId },
      include: WITH_WEIGHTS,
    });
    return row && toDetail(row);
  }

  async findByJoinCode(joinCode: string): Promise<ProjectDetail | null> {
    const row = await this.prisma.project.findUnique({
      where: { join_code: joinCode },
      include: WITH_WEIGHTS,
    });
    return row && toDetail(row);
  }

  async listForUser(userId: string): Promise<ProjectDetail[]> {
    const rows = await this.prisma.project.findMany({
      where: {
        OR: [
          { project_instructor: { some: { user_id: userId } } },
          { project_member: { some: { user_id: userId } } },
        ],
      },
      include: WITH_WEIGHTS,
    });
    return rows.map(toDetail);
  }

  async isInstructor(projectId: string, userId: string): Promise<boolean> {
    const row = await this.prisma.project_instructor.findUnique({
      where: { project_id_user_id: { project_id: projectId, user_id: userId } },
      select: { user_id: true },
    });
    return row !== null;
  }

  async isProjectMember(projectId: string, userId: string): Promise<boolean> {
    const row = await this.prisma.project_member.findUnique({
      where: { project_id_user_id: { project_id: projectId, user_id: userId } },
      select: { user_id: true },
    });
    return row !== null;
  }

  async addMember(projectId: string, userId: string): Promise<boolean> {
    try {
      await this.prisma.project_member.create({
        data: {
          project_id: projectId,
          user_id: userId,
          data_notice_confirmed_at: new Date(),
        },
      });
      return true;
    } catch (err) {
      // PRIMARY KEY (project_id, user_id): already a member, also when two joins race.
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') return false;
      throw err;
    }
  }

  async updateSettings(
    projectId: string,
    { weights, flagThresholdK, term, courseCode, classCode, endDate }: ProjectChange,
  ): Promise<ProjectDetail> {
    const row = await this.prisma.$transaction(async (tx) => {
      if (weights) {
        for (const code of INDICATOR_CODES) {
          await tx.project_indicator_weight.upsert({
            where: { project_id_indicator_code: { project_id: projectId, indicator_code: code } },
            create: { project_id: projectId, indicator_code: code, weight: weights[code] },
            update: { weight: weights[code] },
          });
        }
      }
      return tx.project.update({
        where: { id: projectId },
        data: {
          flag_threshold_k: flagThresholdK,
          term,
          course_code: courseCode,
          class_code: classCode,
          end_date: endDate,
        },
        include: WITH_WEIGHTS,
      });
    });
    return toDetail(row);
  }

  async closeProject(projectId: string): Promise<ProjectDetail> {
    const row = await this.prisma.project.update({
      where: { id: projectId },
      data: { status: 'CLOSED', grouping_locked: true },
      include: WITH_WEIGHTS,
    });
    return toDetail(row);
  }

  async setJoinCode(projectId: string, joinCode: string): Promise<ProjectDetail> {
    try {
      const row = await this.prisma.project.update({
        where: { id: projectId },
        data: { join_code: joinCode },
        include: WITH_WEIGHTS,
      });
      return toDetail(row);
    } catch (err) {
      if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
        throw new JoinCodeTakenError(joinCode);
      }
      throw err;
    }
  }

  async closeEndedBefore(cutoff: Date): Promise<number> {
    const { count } = await this.prisma.project.updateMany({
      where: { status: 'ACTIVE', end_date: { lt: cutoff } },
      data: { status: 'CLOSED', grouping_locked: true },
    });
    return count;
  }

  async deleteProject(projectId: string): Promise<boolean> {
    return this.prisma.$transaction(async (tx) => {
      const deleted = await tx.project.deleteMany({ where: { id: projectId } });
      return deleted.count === 1;
    });
  }

  async findConfig(projectId: string): Promise<ProjectConfig | null> {
    const row = await this.prisma.project.findUnique({
      where: { id: projectId },
      include: WITH_WEIGHTS,
    });
    return (
      row && {
        weights: toWeights(row.project_indicator_weight),
        flagThresholdK: Number(row.flag_threshold_k),
        warmUpWeeks: row.warm_up_weeks,
        minTaskDone: row.min_task_done,
      }
    );
  }
}
