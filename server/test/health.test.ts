import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { loadEnv, resetEnvCache } from '../src/config/env.js';
import { clearTestDatabase, setupTestDatabase, teardownTestDatabase } from './setup.js';

describe('Phase 0 — Health & Environment Foundation', () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('returns 200 OK and connected database status from /api/v1/health', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/health');

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.service).toBe('keyspex-tutorials-server');
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.database).toBe('connected');
  });

  it('rejects startup when JWT secrets are shorter than 32 characters', () => {
    resetEnvCache();
    expect(() =>
      loadEnv({
        JWT_ACCESS_SECRET: 'too-short',
        JWT_REFRESH_SECRET: 'also-too-short'
      })
    ).toThrow(/Invalid server environment configuration/);
    // Restore valid test env
    loadEnv({
      NODE_ENV: 'test',
      JWT_ACCESS_SECRET: 'test-access-secret-minimum-32-characters-long',
      JWT_REFRESH_SECRET: 'test-refresh-secret-minimum-32-characters-long'
    });
  });

  it('returns structured 404 JSON for unknown routes', async () => {
    const app = createApp();
    const res = await request(app).get('/api/v1/nonexistent');

    expect(res.status).toBe(404);
    expect(res.body.success).toBe(false);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
