import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';
import { PrismaAnalysisRepository } from './modules/analysis/repository/AnalysisRepository.js';
import { PrismaFlagRepository } from './modules/analysis/repository/FlagRepository.js';
import { BcryptPasswordHasher } from './modules/identity/service/PasswordHasher.js';
import { SEED_EMAIL_DOMAIN } from './modules/seed/domain/generateDataset.js';
import { PrismaSeedRepository } from './modules/seed/repository/SeedRepository.js';
import { DEMO_PASSWORD, SeedService } from './modules/seed/service/SeedService.js';

// Composition root for `npm run seed` (README → Sample data). Never run against production.
const env = z
  .object({
    DATABASE_URL: z.url(),
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  })
  .parse(process.env);
if (env.NODE_ENV === 'production') {
  console.error('Refusing to seed: NODE_ENV is production.');
  process.exit(1);
}

const seedArg = process.argv.find((a) => a.startsWith('--seed='));
const seed = seedArg ? z.coerce.number().int().parse(seedArg.slice('--seed='.length)) : undefined;
const labelsFile = fileURLToPath(new URL('../seed-labels.json', import.meta.url));

const repository = PrismaSeedRepository.connect(env.DATABASE_URL, (prisma) => ({
  runs: new PrismaAnalysisRepository(prisma),
  flags: new PrismaFlagRepository(prisma),
}));
try {
  const { manifest, preview } = await new SeedService(
    repository,
    new BcryptPasswordHasher(),
    repository,
  ).run({
    seed,
    now: new Date(),
  });
  writeFileSync(labelsFile, `${JSON.stringify(manifest, null, 2)}\n`);

  for (const p of manifest.projects) {
    console.log(`\n${p.name} — ${p.students} Students, expected mode ${p.expectedMode}`);
    console.table(
      preview
        .filter((m) => m.project === p.name)
        .map((m) => ({
          group: m.group,
          kind: m.kind,
          email: m.email,
          behaviour: m.behaviour,
          freeRider: m.freeRider ? 'yes' : '',
          ...Object.fromEntries(
            Object.entries(m.indicators).map(([code, v]) => [code, v?.toFixed(2) ?? '—']),
          ),
          score: m.contributionScore?.toFixed(2) ?? '—',
        })),
    );
  }
  console.log(
    `\nSeeded ${manifest.projects.length} Projects (seed ${manifest.seed}). ` +
      `Indicators above are a preview from analysis/engine; only the archived Project stores its results.\n` +
      `Labels: ${labelsFile}\n` +
      `Sign in as admin@${SEED_EMAIL_DOMAIN}, instructor@${SEED_EMAIL_DOMAIN} or student01…@${SEED_EMAIL_DOMAIN}, ` +
      `password "${DEMO_PASSWORD}".`,
  );
} finally {
  await repository.disconnect();
}
