import argon2 from 'argon2';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { UserModel } from '../src/models/User.js';
import { clearTestDatabase, setupTestDatabase, teardownTestDatabase } from './setup.js';

async function createSuperAdminAndToken(email = 'superadmin@keyspex.test') {
  const app = createApp();
  const password = 'SuperAdminPassword!2026';
  const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
  await UserModel.create({
    name: 'Super Admin',
    email,
    passwordHash,
    role: 'SUPER_ADMIN',
    instituteId: null,
    status: 'ACTIVE'
  });

  const loginRes = await request(app)
    .post('/api/v1/auth/login')
    .send({ email, password });

  expect(loginRes.status).toBe(200);
  return { app, superAdminToken: loginRes.body.data.accessToken as string };
}

describe('Phase 1 — Authentication, RBAC & Multi-Branch Foundation', () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('provisions Owner via Super Admin, prevents Owner from creating Owners, and enforces refresh rotation + reuse detection', async () => {
    const { app, superAdminToken } = await createSuperAdminAndToken();

    const provisionRes = await request(app)
      .post('/api/v1/admin/owners')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        ownerName: 'Aarav Mehta',
        ownerEmail: 'aarav@keyspex.test',
        ownerPhone: '+919800011122',
        password: 'OwnerPassword!2026',
        instituteName: 'Keyspex Tutorials',
        initialBranch: {
          name: 'FC Road Main',
          code: 'FCR1',
          address: '123 Fergusson College Rd, Pune',
          city: 'Pune'
        }
      });

    expect(provisionRes.status).toBe(201);
    expect(provisionRes.body.data.owner.role).toBe('OWNER');
    expect(provisionRes.body.data.owner.passwordHash).toBeUndefined();

    // Owner login
    const loginRes = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'aarav@keyspex.test', password: 'OwnerPassword!2026' });

    expect(loginRes.status).toBe(200);
    const accessToken = loginRes.body.data.accessToken as string;
    const refreshToken1 = loginRes.body.data.refreshToken as string;
    expect(loginRes.body.data.user.instituteName).toBe('Keyspex Tutorials');

    // Owner cannot provision another Owner
    const forbiddenRes = await request(app)
      .post('/api/v1/admin/owners')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        ownerName: 'Rogue Owner',
        ownerEmail: 'rogue@keyspex.test',
        password: 'RoguePassword!2026',
        instituteName: 'Rogue Institute'
      });
    expect(forbiddenRes.status).toBe(403);

    // Owner profile works
    const profileRes = await request(app)
      .get('/api/v1/owner/profile')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(profileRes.status).toBe(200);
    expect(profileRes.body.data.branchSummary.active).toBe(1);

    // Refresh token rotates cleanly
    const refreshRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: refreshToken1 });
    expect(refreshRes.status).toBe(200);
    const refreshToken2 = refreshRes.body.data.refreshToken as string;
    expect(refreshToken2).not.toBe(refreshToken1);

    // Reusing refreshToken1 triggers family revocation (401)
    const reuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: refreshToken1 });
    expect(reuseRes.status).toBe(401);
    expect(reuseRes.body.error.code).toBe('REFRESH_TOKEN_REUSED');

    // refreshToken2 from the same family is now also revoked
    const afterReuseRes = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: refreshToken2 });
    expect(afterReuseRes.status).toBe(401);
  });

  it('enforces strict institute isolation and supports multi-branch CRUD + archive/reactivate', async () => {
    const { app, superAdminToken } = await createSuperAdminAndToken();

    await request(app)
      .post('/api/v1/admin/owners')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        ownerName: 'Owner One',
        ownerEmail: 'owner1@keyspex.test',
        password: 'PasswordOne!2026',
        instituteName: 'Keyspex Tutorials'
      });

    await request(app)
      .post('/api/v1/admin/owners')
      .set('Authorization', `Bearer ${superAdminToken}`)
      .send({
        ownerName: 'Owner Two',
        ownerEmail: 'owner2@keyspex.test',
        password: 'PasswordTwo!2026',
        instituteName: 'Other Academy'
      });

    const login1 = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'owner1@keyspex.test', password: 'PasswordOne!2026' });
    const token1 = login1.body.data.accessToken as string;

    const login2 = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'owner2@keyspex.test', password: 'PasswordTwo!2026' });
    const token2 = login2.body.data.accessToken as string;

    // Owner 1 creates two branches
    const b1Res = await request(app)
      .post('/api/v1/branches')
      .set('Authorization', `Bearer ${token1}`)
      .send({
        name: 'Kothrud Center',
        code: 'KOT1',
        address: 'Paud Road, Pune',
        city: 'Pune'
      });
    expect(b1Res.status).toBe(201);
    const branchId = b1Res.body.data.id as string;

    // Owner 2 cannot view or modify Owner 1's branch
    const crossGet = await request(app)
      .get(`/api/v1/branches/${branchId}`)
      .set('Authorization', `Bearer ${token2}`);
    expect(crossGet.status).toBe(404);

    const crossPatch = await request(app)
      .patch(`/api/v1/branches/${branchId}`)
      .set('Authorization', `Bearer ${token2}`)
      .send({ name: 'Hijacked' });
    expect(crossPatch.status).toBe(404);

    // Owner 1 archives then reactivates branch
    const archiveRes = await request(app)
      .patch(`/api/v1/branches/${branchId}`)
      .set('Authorization', `Bearer ${token1}`)
      .send({ status: 'ARCHIVED' });
    expect(archiveRes.status).toBe(200);
    expect(archiveRes.body.data.status).toBe('ARCHIVED');
    expect(archiveRes.body.data.archivedAt).toBeTruthy();

    const activeList = await request(app)
      .get('/api/v1/branches?status=ACTIVE')
      .set('Authorization', `Bearer ${token1}`);
    expect(activeList.body.data).toHaveLength(0);

    const reactivateRes = await request(app)
      .patch(`/api/v1/branches/${branchId}`)
      .set('Authorization', `Bearer ${token1}`)
      .send({ status: 'ACTIVE' });
    expect(reactivateRes.status).toBe(200);
    expect(reactivateRes.body.data.status).toBe('ACTIVE');
  });
});
