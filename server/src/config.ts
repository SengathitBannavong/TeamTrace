import { z } from 'zod';

// Add a variable here when a feature starts using it; .env.example lists them all.
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  DATABASE_URL: z.url(),
  JWT_SECRET: z.string().min(32),
  // NFR-09: a session lasts at most 24 h; spec/07-api.md sets 8 h.
  JWT_EXPIRES_IN_HOURS: z.coerce.number().positive().max(24).default(8),
  SYNC_CRON: z.string().default('0 */6 * * *'),
  GITHUB_APP_ID: z.string().optional(),
  GITHUB_APP_PRIVATE_KEY_PATH: z.string().optional(),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return schema.parse(env);
}
