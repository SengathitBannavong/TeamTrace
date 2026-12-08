import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApp } from '../../app.js';
import type { IAuthService } from '../identity/service/AuthService.js';
import type { IUserService } from '../identity/service/UserService.js';
import { HealthService } from './service/HealthService.js';

const appWith = (databaseUp: boolean) =>
  createApp({
    health: new HealthService({ databaseUp: async () => databaseUp }),
    auth: {} as IAuthService,
    users: {} as IUserService,
  });

describe('GET /api/v1/health', () => {
  it('returns 200 when the database is up', async () => {
    const res = await request(appWith(true)).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', database: 'up' });
  });

  it('returns 503 when the database is down', async () => {
    const res = await request(appWith(false)).get('/api/v1/health');
    expect(res.status).toBe(503);
    expect(res.body.database).toBe('down');
  });

  it('unknown routes use the spec error format', async () => {
    const res = await request(appWith(true)).get('/api/v1/nope');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      error: { code: 'NOT_FOUND', message: 'Route not found', details: {} },
    });
  });
});
