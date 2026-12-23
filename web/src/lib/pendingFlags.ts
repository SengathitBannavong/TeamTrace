import { listProjectFlags, type FlagRecord } from '@/api/flags';
import { projectApi, type StudentProject } from '@/api/projects';
import { isOpenFlag } from './report';

export type PendingFlags = { project: StudentProject; flags: FlagRecord[] }[];

// Active Projects only: a closed one takes no more decisions (BR-33).
// ponytail: one call per Project; add GET /me/instructor-flags if an Instructor has dozens.
export async function loadPendingFlags(): Promise<PendingFlags> {
  const { projects } = await projectApi.listMine();
  return Promise.all(
    projects
      .filter((project) => project.status === 'ACTIVE')
      .map(async (project) => {
        const { flags } = await listProjectFlags(project.id);
        return { project, flags: flags.filter((flag) => isOpenFlag(flag.status)) };
      }),
  );
}
