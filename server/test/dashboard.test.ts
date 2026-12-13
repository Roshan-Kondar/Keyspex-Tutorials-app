import argon2 from 'argon2';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { UserModel } from '../src/models/User.js';
import { provisionOwnerAccount } from '../src/modules/auth/auth.service.js';
import { clearTestDatabase, setupTestDatabase, teardownTestDatabase } from './setup.js';

describe('Phase 2 — Owner Dashboard & Branch Stats', () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('returns empty-safe metrics for All Branches and individual branch filters and isolates cross-institute queries', async () => {
    const app = createApp();
    const superAdminHash = await argon2.hash('SuperAdminPass!2026', { type: argon2.argon2id });
    const superAdmin = await UserModel.create({
      name: 'Super Admin',
      email: 'admin@keyspex.test',
      passwordHash: superAdminHash,
      role: 'SUPER_ADMIN',
      instituteId: null,
      status: 'ACTIVE'
    });

    const p1 = await provisionOwnerAccount({
      actorUserId: superAdmin._id.toString(),
      ownerName: 'Owner 1',
      ownerEmail: 'o1@keyspex.test',
      password: 'OwnerPass!2026',
      instituteName: 'Keyspex Tutorials',
      initialBranch: {
        name: 'Camp Branch',
        code: 'CAMP',
        address: 'MG Road, Pune'
      }
    });

    const p2 = await provisionOwnerAccount({
      actorUserId: superAdmin._id.toString(),
      ownerName: 'Owner 2',
      ownerEmail: 'o2@keyspex.test',
      password: 'OwnerPass!2026',
      instituteName: 'Other Tutorials',
      initialBranch: {
        name: 'Other Branch',
        code: 'OTH',
        address: 'Mumbai'
      }
    });

    const login1 = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'o1@keyspex.test', password: 'OwnerPass!2026' });
    const token1 = login1.body.data.accessToken as string;

    const overviewAll = await request(app)
      .get('/api/v1/dashboard/overview?branchId=ALL')
      .set('Authorization', `Bearer ${token1}`);

    expect(overviewAll.status).toBe(200);
    expect(overviewAll.body.data.filters.branchName).toBe('All Branches');
    expect(overviewAll.body.data.metrics).toEqual({
      totalActiveStudents: 0,
      totalTeachers: 0,
      totalActiveBranches: 1,
      feesCollectedInPeriodPaise: 0,
      outstandingBalancePaise: 0,
      overdueBalancePaise: 0,
      totalExpectedPaise: 0
    });

    const branch1Id = p1.initialBranch!.id;
    const overviewBranch = await request(app)
      .get(`/api/v1/dashboard/overview?branchId=${branch1Id}`)
      .set('Authorization', `Bearer ${token1}`);
    expect(overviewBranch.status).toBe(200);
    expect(overviewBranch.body.data.filters.branchName).toBe('Camp Branch');

    const branchDetail = await request(app)
      .get(`/api/v1/branches/${branch1Id}`)
      .set('Authorization', `Bearer ${token1}`);
    expect(branchDetail.status).toBe(200);
    expect(branchDetail.body.data.stats).toEqual({
      activeStudents: 0,
      teachers: 0,
      classes: 0,
      outstandingPaise: 0
    });

    // Cross-institute branch filter must fail with 404
    const crossOverview = await request(app)
      .get(`/api/v1/dashboard/overview?branchId=${p2.initialBranch!.id}`)
      .set('Authorization', `Bearer ${token1}`);
    expect(crossOverview.status).toBe(404);
  });
});
