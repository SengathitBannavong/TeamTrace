import { Prisma, type PrismaClient } from '../../../generated/prisma/client.js';
import {
  INDICATOR_CODES,
  JoinCodeTakenError,
  type IndicatorWeights,
  type NewProject,
  type ProjectDetail,
  type ProjectStatus,
} from '../domain/ProjectConfig.js';

export interface IProjectRepository {
  /** @throws JoinCodeTakenError when the Join Code is already used by another Project */
  create(project: NewProject): Promise<ProjectDetail>;
}

const WITH_WEIGHTS = { project_indicator_weight: true } as const;
type ProjectRow = Prisma.projectGetPayload<{ include: typeof WITH_WEIGHTS }>;

const toDetail = (row: ProjectRow): ProjectDetail => ({
  id: row.id,
  name: row.name,
  startDate: row.start_date,
  endDate: row.end_date,
  minGroupSize: row.min_group_size,
  maxGroupSize: row.max_group_size,
  flagThresholdK: Number(row.flag_threshold_k),
  warmUpWeeks: row.warm_up_weeks,
  joinCode: row.join_code,
  status: row.status as ProjectStatus,
  groupingLocked: row.grouping_locked,
  weights: Object.fromEntries(
    row.project_indicator_weight.map((w) => [w.indicator_code, w.weight]),
  ) as IndicatorWeights,
});

export class PrismaProjectRepository implements IProjectRepository {
  constructor(private readonly prisma: PrismaClient) {}

  async create(project: NewProject): Promise<ProjectDetail> {
    try {
      const row = await this.prisma.project.create({
        data: {
          name: project.name,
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
}
