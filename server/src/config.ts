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
  // US-22: GitHub OAuth App used only to prove which GitHub account a Student owns.
  GITHUB_OAUTH_CLIENT_ID: z.string().optional(),
  GITHUB_OAUTH_CLIENT_SECRET: z.string().optional(),
  GITHUB_OAUTH_CALLBACK_URL: z.url().optional(),
  // US-45: empty values (as in .env.example) mean the LLM feature is off.
  LLM_API_KEY: z.string().optional(),
  LLM_BASE_URL: z.string().optional(),
  LLM_MODEL: z.string().optional(),
  LLM_TIMEOUT_MS: z.coerce.number().int().positive().default(10000),
});

export type Config = z.infer<typeof schema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return schema.parse(env);
}
