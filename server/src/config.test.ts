import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

describe('loadConfig', () => {
  it('defaults the sync schedule and leaves GitHub App settings optional', () => {
    const config = loadConfig({
      DATABASE_URL: 'postgresql://user:pass@localhost:5432/teamtrace',
      JWT_SECRET: 'x'.repeat(32),
    });

    expect(config.SYNC_CRON).toBe('0 */6 * * *');
    expect(config.GITHUB_APP_ID).toBeUndefined();
    expect(config.GITHUB_APP_PRIVATE_KEY_PATH).toBeUndefined();
    expect(config.GITHUB_OAUTH_CLIENT_ID).toBeUndefined();
  });
});
