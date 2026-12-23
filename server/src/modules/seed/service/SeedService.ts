import type { IPasswordHasher } from '../../identity/service/PasswordHasher.js';
import { analyseArchives, type IProjectArchiver } from '../domain/archiveAnalysis.js';
import { DEFAULT_SEED, generateDataset, SEED_EMAIL_DOMAIN } from '../domain/generateDataset.js';
import {
  buildManifest,
  previewAnalysis,
  type LabelManifest,
  type MemberPreview,
} from '../domain/SeedReport.js';
import type { ISeedRepository } from '../repository/SeedRepository.js';

// Local development and demos only; README → Sample data lists it.
export const DEMO_PASSWORD = 'teamtrace-demo';

export type SeedResult = { manifest: LabelManifest; preview: MemberPreview[] };

export class SeedService {
  constructor(
    private readonly repository: ISeedRepository,
    private readonly hasher: Pick<IPasswordHasher, 'hash'>,
    private readonly archiver: IProjectArchiver,
  ) {}

  async run({ seed = DEFAULT_SEED, now }: { seed?: number; now: Date }): Promise<SeedResult> {
    const data = generateDataset({ seed, now });
    await this.repository.replace(data, await this.hasher.hash(DEMO_PASSWORD), SEED_EMAIL_DOMAIN);
    for (const archive of analyseArchives(data)) await this.archiver.archive(archive);
    return { manifest: buildManifest(data, seed, now), preview: previewAnalysis(data, now) };
  }
}
