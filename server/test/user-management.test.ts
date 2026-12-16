import argon2 from 'argon2';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { UserModel } from '../src/models/User.js';
import { provisionOwnerAccount } from '../src/modules/auth/auth.service.js';
import { decryptCredentialSecret, encryptCredentialSecret } from '../src/utils/credentialVault.js';
import { clearTestDatabase, setupTestDatabase, teardownTestDatabase } from './setup.js';

async function setupTwoInstitutes() {
  const app = createApp();
  const hash = await argon2.hash('SuperPass!2026', { type: argon2.argon2id });
  const superAdmin = await UserModel.create({
    name: 'Admin',
    email: 'admin@keyspex.test',
    passwordHash: hash,
    role: 'SUPER_ADMIN',
    instituteId: null,
    status: 'ACTIVE'
  });

  const ownerA = await provisionOwnerAccount({
    actorUserId: superAdmin._id.toString(),
    ownerName: 'Owner Alpha',
    ownerEmail: 'ownera@keyspex.test',
    password: 'OwnerPass!2026',
    instituteName: 'Alpha Tutorials',
    initialBranch: { name: 'Main Branch', code: 'MAIN', address: 'Pune' }
  });

  const ownerB = await provisionOwnerAccount({
    actorUserId: superAdmin._id.toString(),
    ownerName: 'Owner Beta',
    ownerEmail: 'ownerb@keyspex.test',
    password: 'OwnerPass!2026',
    instituteName: 'Beta Academy',
    initialBranch: { name: 'Beta Branch', code: 'BETA', address: 'Mumbai' }
  });

  const [loginA, loginB, loginSuper] = await Promise.all([
    request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'ownera@keyspex.test', password: 'OwnerPass!2026' }),
    request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'ownerb@keyspex.test', password: 'OwnerPass!2026' }),
    request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'admin@keyspex.test', password: 'SuperPass!2026' })
  ]);

  const tokenA = loginA.body.data.accessToken as string;
  const tokenB = loginB.body.data.accessToken as string;
  const superToken = loginSuper.body.data.accessToken as string;

  const b2Res = await request(app)
    .post('/api/v1/branches')
    .set('Authorization', `Bearer ${tokenA}`)
    .send({ name: 'West Branch', code: 'WEST', address: 'Baner' });

  return {
    app,
    tokenA,
    tokenB,
    superToken,
    branch1Id: ownerA.initialBranch!.id,
    branch2Id: b2Res.body.data.id as string,
    branchBId: ownerB.initialBranch!.id
  };
}

describe('Owner User Management — Credential Vault, Filters, Search & RBAC Isolation', () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('encrypts and decrypts credentials safely and rejects tampered payloads', () => {
    const encrypted = encryptCredentialSecret('KSPX-Secret99!');
    expect(encrypted.startsWith('v1:')).toBe(true);
    expect(encrypted).not.toContain('KSPX-Secret99!');
    expect(decryptCredentialSecret(encrypted)).toBe('KSPX-Secret99!');
    expect(decryptCredentialSecret(`${encrypted}tampered`)).toBeNull();
    expect(decryptCredentialSecret(null)).toBeNull();
  });

  it('lists students, teachers, and parents with decrypted passwords, supports all filters/search, tracks password changes, and exports CSV', async () => {
    const { app, tokenA, branch1Id, branch2Id } = await setupTwoInstitutes();

    const batch1 = await request(app)
      .post('/api/v1/classes')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ branchId: branch1Id, name: 'Batch 10A', code: '10A' });
    const batch2 = await request(app)
      .post('/api/v1/classes')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ branchId: branch2Id, name: 'Batch 12B', code: '12B' });

    const s1 = await request(app)
      .post('/api/v1/students')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        branchId: branch1Id,
        classBatchId: batch1.body.data.id,
        fullName: 'Aarav Sharma',
        phone: '+919800001111',
        guardianName: 'Rajesh Sharma',
        guardianPhone: '+919800002222',
        guardianRelation: 'Father'
      });

    const s2 = await request(app)
      .post('/api/v1/students')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        branchId: branch2Id,
        classBatchId: batch2.body.data.id,
        fullName: '=FORMULA(Meera)',
        phone: '+919800003333',
        guardianName: 'Kavita Joshi',
        guardianPhone: '+919800004444',
        guardianRelation: 'Mother'
      });

    const teacherRes = await request(app)
      .post('/api/v1/teachers')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        name: 'Prof. Neha Verma',
        email: 'neha@alpha.test',
        phone: '+919811112222',
        qualification: 'M.Sc Physics',
        branchIds: [branch1Id]
      });
    expect(teacherRes.status).toBe(201);
    const teacherTempPwd = teacherRes.body.data.temporaryCredentialNotice.temporaryPassword as string;

    // Before student/parent provisioning, both show up as NOT_SET
    const initialList = await request(app)
      .get('/api/v1/owner/users')
      .set('Authorization', `Bearer ${tokenA}`)
      .query({ status: 'NOT_SET' });
    expect(initialList.status).toBe(200);
    expect(initialList.body.data.items.length).toBe(4); // 2 students + 2 unprovisioned parents

    // Issue student & parent credentials for Aarav
    const s1Creds = await request(app)
      .post(`/api/v1/students/${s1.body.data.id}/credentials`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ sendVia: 'NONE' });
    const p1Creds = await request(app)
      .post(`/api/v1/students/${s1.body.data.id}/parent-credentials`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ sendVia: 'NONE' });

    expect(s1Creds.status).toBe(200);
    expect(p1Creds.status).toBe(200);
    const s1TempPwd = s1Creds.body.data.temporaryCredentialNotice.temporaryPassword as string;
    const s1LoginId = s1Creds.body.data.temporaryCredentialNotice.loginId as string;
    const p1TempPwd = p1Creds.body.data.temporaryCredentialNotice.temporaryPassword as string;

    // Owner lists all users and sees stored passwords
    const allUsersRes = await request(app)
      .get('/api/v1/owner/users')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(allUsersRes.status).toBe(200);
    expect(allUsersRes.body.data.summary.byRole).toEqual({
      ALL: 5,
      STUDENT: 2,
      TEACHER: 1,
      PARENT: 2
    });

    const aaravItem = allUsersRes.body.data.items.find(
      (u: { loginId: string | null }) => u.loginId === s1LoginId
    );
    expect(aaravItem).toBeDefined();
    expect(aaravItem.password).toBe(s1TempPwd);
    expect(aaravItem.credentialStatus).toBe('TEMP_PASSWORD');

    const teacherItem = allUsersRes.body.data.items.find(
      (u: { role: string }) => u.role === 'TEACHER'
    );
    expect(teacherItem.loginId).toBe('KSPX-T-0001');
    expect(teacherItem.email).toBe('neha@alpha.test');
    expect(teacherItem.password).toBe(teacherTempPwd);

    const parentItem = allUsersRes.body.data.items.find(
      (u: { role: string; userId: string | null }) => u.role === 'PARENT' && u.userId !== null
    );
    expect(parentItem.password).toBe(p1TempPwd);

    // Student logs in and changes password -> Owner immediately sees the new password & ACTIVE status
    const s1Login = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: s1LoginId, password: s1TempPwd });
    expect(s1Login.status).toBe(200);
    const s1Token = s1Login.body.data.accessToken as string;

    const changePwdRes = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${s1Token}`)
      .send({ currentPassword: s1TempPwd, newPassword: 'AaravNewPass!2026' });
    expect(changePwdRes.status).toBe(200);

    const afterChangeRes = await request(app)
      .get('/api/v1/owner/users')
      .set('Authorization', `Bearer ${tokenA}`)
      .query({ role: 'STUDENT', status: 'ACTIVE', search: s1LoginId });
    expect(afterChangeRes.status).toBe(200);
    expect(afterChangeRes.body.data.items).toHaveLength(1);
    expect(afterChangeRes.body.data.items[0].password).toBe('AaravNewPass!2026');
    expect(afterChangeRes.body.data.items[0].credentialStatus).toBe('ACTIVE');

    // Filter by branch2 + classBatch2
    const branch2Filter = await request(app)
      .get('/api/v1/owner/users')
      .set('Authorization', `Bearer ${tokenA}`)
      .query({ branchId: branch2Id, classBatchId: batch2.body.data.id });
    expect(branch2Filter.status).toBe(200);
    expect(branch2Filter.body.data.items.length).toBe(2); // Meera + Kavita (unprovisioned parent)

    // Unified credential reset for teacher with custom password
    const resetTeacherRes = await request(app)
      .post('/api/v1/owner/users/credentials')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        role: 'TEACHER',
        teacherId: teacherItem.teacherId,
        customPassword: 'TeacherCustom!99'
      });
    expect(resetTeacherRes.status).toBe(200);
    expect(resetTeacherRes.body.data.temporaryCredentialNotice.temporaryPassword).toBe(
      'TeacherCustom!99'
    );

    // Teacher can log in with the custom password
    const teacherLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'neha@alpha.test', password: 'TeacherCustom!99' });
    expect(teacherLogin.status).toBe(200);

    // Deactivate student -> status becomes INACTIVE and login is blocked
    const deactivateRes = await request(app)
      .patch(`/api/v1/owner/users/${aaravItem.userId}/status`)
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ status: 'INACTIVE' });
    expect(deactivateRes.status).toBe(200);
    expect(deactivateRes.body.data.status).toBe('INACTIVE');

    const blockedLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: s1LoginId, password: 'AaravNewPass!2026' });
    expect(blockedLogin.status).toBe(403);

    // CSV export works, excludes Credential Status / Must Change Password / Details, includes Class, and sanitizes formula cells
    const csvRes = await request(app)
      .get('/api/v1/owner/users/export.csv')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    const firstHeaderLine = csvRes.text.split(/\r?\n/)[0];
    expect(firstHeaderLine).toBe(
      '"Role","Name","Login ID","Email","Phone","Password","Branches","Class"'
    );
    expect(firstHeaderLine).not.toContain('Credential Status');
    expect(firstHeaderLine).not.toContain('Must Change Password');
    expect(firstHeaderLine).not.toContain('Details');
    expect(csvRes.text).toContain('Batch 10A');
    expect(csvRes.text).toContain("'=FORMULA(Meera)");
    expect(csvRes.text).toContain('TeacherCustom!99');

    // Verify ascending (default) and descending Login ID sorting for Students
    const s3 = await request(app)
      .post('/api/v1/students')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        branchId: branch1Id,
        classBatchId: batch1.body.data.id,
        fullName: 'Abhishek Alpha',
        phone: '+919800009991',
        guardianName: 'Rajesh Alpha',
        guardianPhone: '+919800009992'
      });
    expect(s3.status).toBe(201);
    expect(s3.body.data.studentCode).toBe('KSPX-10A-002');

    const ascStudents = await request(app)
      .get('/api/v1/owner/users')
      .set('Authorization', `Bearer ${tokenA}`)
      .query({ role: 'STUDENT' });
    expect(ascStudents.status).toBe(200);
    expect(ascStudents.body.data.items.map((u: { loginId: string }) => u.loginId)).toEqual([
      'KSPX-10A-001',
      'KSPX-10A-002',
      'KSPX-12B-001'
    ]);

    const descStudents = await request(app)
      .get('/api/v1/owner/users')
      .set('Authorization', `Bearer ${tokenA}`)
      .query({ role: 'STUDENT', sortOrder: 'desc' });
    expect(descStudents.status).toBe(200);
    expect(descStudents.body.data.items.map((u: { loginId: string }) => u.loginId)).toEqual([
      'KSPX-12B-001',
      'KSPX-10A-002',
      'KSPX-10A-001'
    ]);

    // User.toJSON() never leaks encryptedPassword or passwordHash
    const dbUser = await UserModel.findById(aaravItem.userId);
    const jsonUser = dbUser!.toJSON() as unknown as Record<string, unknown>;
    expect(jsonUser.passwordHash).toBeUndefined();
    expect(jsonUser.encryptedPassword).toBeUndefined();
    expect(s2.status).toBe(201);
  });

  it('strictly blocks non-owners (student, teacher, parent, super_admin) and isolates cross-institute access', async () => {
    const { app, tokenA, tokenB, superToken, branch1Id } = await setupTwoInstitutes();

    const s1 = await request(app)
      .post('/api/v1/students')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({
        branchId: branch1Id,
        fullName: 'Rohan Kulkarni',
        phone: '+919800005555',
        guardianName: 'Suresh Kulkarni',
        guardianPhone: '+919800006666'
      });

    const [sCreds, pCreds, tRes] = await Promise.all([
      request(app)
        .post(`/api/v1/students/${s1.body.data.id}/credentials`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({}),
      request(app)
        .post(`/api/v1/students/${s1.body.data.id}/parent-credentials`)
        .set('Authorization', `Bearer ${tokenA}`)
        .send({}),
      request(app)
        .post('/api/v1/teachers')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Teacher One',
          email: 't1@alpha.test',
          branchIds: [branch1Id]
        })
    ]);

    const [sLogin, pLogin, tLogin] = await Promise.all([
      request(app).post('/api/v1/auth/login').send({
        identifier: sCreds.body.data.temporaryCredentialNotice.loginId,
        password: sCreds.body.data.temporaryCredentialNotice.temporaryPassword
      }),
      request(app).post('/api/v1/auth/login').send({
        identifier: pCreds.body.data.temporaryCredentialNotice.loginId,
        password: pCreds.body.data.temporaryCredentialNotice.temporaryPassword
      }),
      request(app).post('/api/v1/auth/login').send({
        email: 't1@alpha.test',
        password: tRes.body.data.temporaryCredentialNotice.temporaryPassword
      })
    ]);

    for (const nonOwnerToken of [
      sLogin.body.data.accessToken,
      pLogin.body.data.accessToken,
      tLogin.body.data.accessToken,
      superToken
    ]) {
      const res = await request(app)
        .get('/api/v1/owner/users')
        .set('Authorization', `Bearer ${nonOwnerToken}`);
      expect(res.status).toBe(403);
    }

    // Owner B cannot see Owner A's users or mutate them
    const ownerBList = await request(app)
      .get('/api/v1/owner/users')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(ownerBList.status).toBe(200);
    expect(ownerBList.body.data.items).toHaveLength(0);

    const crossStatus = await request(app)
      .patch(`/api/v1/owner/users/${sCreds.body.data.userId}/status`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ status: 'INACTIVE' });
    expect(crossStatus.status).toBe(404);

    const crossReset = await request(app)
      .post('/api/v1/owner/users/credentials')
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ role: 'STUDENT', studentId: s1.body.data.id });
    expect(crossReset.status).toBe(404);
  });
});
