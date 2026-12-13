import argon2 from 'argon2';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { UserModel } from '../src/models/User.js';
import { provisionOwnerAccount } from '../src/modules/auth/auth.service.js';
import { clearTestDatabase, setupTestDatabase, teardownTestDatabase } from './setup.js';

async function setupOwnerContext() {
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

  const o1 = await provisionOwnerAccount({
    actorUserId: superAdmin._id.toString(),
    ownerName: 'Owner One',
    ownerEmail: 'owner1@keyspex.test',
    password: 'OwnerPass!2026',
    instituteName: 'Keyspex Tutorials',
    initialBranch: { name: 'Main Branch', code: 'MAIN', address: 'Pune' }
  });

  const o2 = await provisionOwnerAccount({
    actorUserId: superAdmin._id.toString(),
    ownerName: 'Owner Two',
    ownerEmail: 'owner2@keyspex.test',
    password: 'OwnerPass!2026',
    instituteName: 'Second Institute',
    initialBranch: { name: 'Branch B', code: 'BRB', address: 'Nagpur' }
  });

  const l1 = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'owner1@keyspex.test', password: 'OwnerPass!2026' });
  const l2 = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'owner2@keyspex.test', password: 'OwnerPass!2026' });

  return {
    app,
    token1: l1.body.data.accessToken as string,
    branch1Id: o1.initialBranch!.id,
    token2: l2.body.data.accessToken as string,
    branch2Id: o2.initialBranch!.id
  };
}

describe('Phase 3 — Student Management & Excel/CSV Import', () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('creates students with institute-scoped uniqueness and allows shared sibling phone numbers', async () => {
    const { app, token1, branch1Id, token2, branch2Id } = await setupOwnerContext();

    // Auto-generated code
    const s1 = await request(app)
      .post('/api/v1/students')
      .set('Authorization', `Bearer ${token1}`)
      .send({
        branchId: branch1Id,
        fullName: 'Riya Sharma',
        phone: '+919811122233',
        guardianName: 'Anita Sharma',
        guardianPhone: '+919811122200'
      });
    expect(s1.status).toBe(201);
    expect(s1.body.data.studentCode).toBe('KSPX-0001');

    // Sibling sharing same phone number must succeed
    const s2 = await request(app)
      .post('/api/v1/students')
      .set('Authorization', `Bearer ${token1}`)
      .send({
        branchId: branch1Id,
        studentCode: 'CUSTOM-02',
        fullName: 'Kabir Sharma',
        phone: '+919811122233',
        guardianName: 'Anita Sharma',
        guardianPhone: '+919811122200'
      });
    expect(s2.status).toBe(201);

    // Duplicate studentCode within same institute fails with 409
    const dupSame = await request(app)
      .post('/api/v1/students')
      .set('Authorization', `Bearer ${token1}`)
      .send({
        branchId: branch1Id,
        studentCode: 'CUSTOM-02',
        fullName: 'Someone Else',
        phone: '+919899988877',
        guardianName: 'Parent',
        guardianPhone: '+919899988866'
      });
    expect(dupSame.status).toBe(409);

    // Same studentCode in a DIFFERENT institute succeeds
    const otherInst = await request(app)
      .post('/api/v1/students')
      .set('Authorization', `Bearer ${token2}`)
      .send({
        branchId: branch2Id,
        studentCode: 'CUSTOM-02',
        fullName: 'Other Student',
        phone: '+919899988877',
        guardianName: 'Other Parent',
        guardianPhone: '+919899988866'
      });
    expect(otherInst.status).toBe(201);

    // Search works
    const searchRes = await request(app)
      .get('/api/v1/students?search=Kabir')
      .set('Authorization', `Bearer ${token1}`);
    expect(searchRes.status).toBe(200);
    expect(searchRes.body.data.items).toHaveLength(1);
    expect(searchRes.body.data.items[0].studentCode).toBe('CUSTOM-02');
  });

  it('supports CSV template download, flexible column mapping preview, duplicate detection, idempotent confirm, and formula-safe error export', async () => {
    const { app, token1, branch1Id } = await setupOwnerContext();

    // Seed existing student for DB duplicate check
    await request(app)
      .post('/api/v1/students')
      .set('Authorization', `Bearer ${token1}`)
      .send({
        branchId: branch1Id,
        studentCode: 'EXIST-100',
        fullName: 'Existing Student',
        phone: '+919000011111',
        guardianName: 'Guardian One',
        guardianPhone: '+919000011112'
      });

    // Download CSV & XLSX templates
    const csvTpl = await request(app)
      .get('/api/v1/students/import/template?format=csv')
      .set('Authorization', `Bearer ${token1}`);
    expect(csvTpl.status).toBe(200);
    expect(csvTpl.text).toContain('studentCode');

    const xlsxTpl = await request(app)
      .get('/api/v1/students/import/template?format=xlsx')
      .set('Authorization', `Bearer ${token1}`);
    expect(xlsxTpl.status).toBe(200);

    // Upload custom-header CSV with valid, duplicate, invalid, and formula-injection test row
    const csvContent = [
      'Student Name,Mobile,Parent Name,Parent Mobile,Roll No,Email',
      'Ananya Joshi,+919111122221,Meera Joshi,+919111122222,IMP-01,ananya@example.test',
      'Existing Student,+919000011111,Guardian One,+919000011112,EXIST-100,exist@example.test',
      'Ananya Joshi,+919111122221,Meera Joshi,+919111122222,IMP-01,ananya@example.test',
      '=CMD|\'/C calc\'!A0,12,Bad Row Parent,+919111122225,BAD-01,not-an-email'
    ].join('\n');

    const previewRes = await request(app)
      .post('/api/v1/students/import/preview')
      .set('Authorization', `Bearer ${token1}`)
      .field('branchId', branch1Id)
      .field('mode', 'FLEXIBLE_MAPPING')
      .attach('file', Buffer.from(csvContent, 'utf-8'), {
        filename: 'students.csv',
        contentType: 'text/csv'
      });

    expect(previewRes.status).toBe(201);
    const jobId = previewRes.body.data.jobId as string;
    expect(previewRes.body.data.summary.total).toBe(4);
    expect(previewRes.body.data.summary.valid).toBe(1);
    expect(previewRes.body.data.summary.duplicate).toBe(2);
    expect(previewRes.body.data.summary.invalid).toBe(1);

    // Idempotent confirm
    const confirm1 = await request(app)
      .post('/api/v1/students/import/confirm')
      .set('Authorization', `Bearer ${token1}`)
      .set('Idempotency-Key', 'imp-key-001')
      .send({ jobId });
    expect(confirm1.status).toBe(200);
    expect(confirm1.body.data.summary.created).toBe(1);
    expect(confirm1.body.data.summary.skipped).toBe(2);
    expect(confirm1.body.data.summary.failed).toBe(1);

    // Retry with same Idempotency-Key replays exact summary and does NOT create duplicates
    const confirm2 = await request(app)
      .post('/api/v1/students/import/confirm')
      .set('Authorization', `Bearer ${token1}`)
      .set('Idempotency-Key', 'imp-key-001')
      .send({ jobId });
    expect(confirm2.status).toBe(200);
    expect(confirm2.body.data.summary.created).toBe(1);

    // Error report neutralizes formula injection
    const errCsv = await request(app)
      .get(`/api/v1/students/import/${jobId}/errors.csv`)
      .set('Authorization', `Bearer ${token1}`);
    expect(errCsv.status).toBe(200);
    expect(errCsv.text).toContain("'=CMD");
  });

  it('parses valid XLSX upload and rejects unsupported file types', async () => {
    const { app, token1, branch1Id } = await setupOwnerContext();

    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet('Roster');
    sheet.addRow(['fullName', 'phone', 'guardianName', 'guardianPhone']);
    sheet.addRow(['Siddharth Rao', '+919222233331', 'Prakash Rao', '+919222233332']);
    const xlsxBuf = Buffer.from(await wb.xlsx.writeBuffer());

    const previewRes = await request(app)
      .post('/api/v1/students/import/preview')
      .set('Authorization', `Bearer ${token1}`)
      .field('branchId', branch1Id)
      .field('mode', 'TEMPLATE')
      .attach('file', xlsxBuf, {
        filename: 'roster.xlsx',
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });
    expect(previewRes.status).toBe(201);
    expect(previewRes.body.data.summary.valid).toBe(1);

    const badFileRes = await request(app)
      .post('/api/v1/students/import/preview')
      .set('Authorization', `Bearer ${token1}`)
      .field('branchId', branch1Id)
      .attach('file', Buffer.from('MZfakeexe'), {
        filename: 'malware.exe',
        contentType: 'application/octet-stream'
      });
    expect(badFileRes.status).toBe(400);
    expect(badFileRes.body.error.code).toBe('UNSUPPORTED_FILE_TYPE');

    // Malformed CSV (unclosed quote) is cleanly rejected
    const malformedCsvRes = await request(app)
      .post('/api/v1/students/import/preview')
      .set('Authorization', `Bearer ${token1}`)
      .field('branchId', branch1Id)
      .attach('file', Buffer.from('fullName,phone\n"Unclosed,1234567890'), {
        filename: 'broken.csv',
        contentType: 'text/csv'
      });
    expect(malformedCsvRes.status).toBe(400);
    expect(malformedCsvRes.body.error.code).toBe('MALFORMED_CSV');

    // Flexible mapping override via PATCH /:jobId/mapping (blocks disallowed internal keys like role)
    const unmappedCsv = [
      'ColA,ColB,ColC,ColD',
      'Kiran Patel,+919333344441,Meena Patel,+919333344442'
    ].join('\n');
    const preview2 = await request(app)
      .post('/api/v1/students/import/preview')
      .set('Authorization', `Bearer ${token1}`)
      .field('branchId', branch1Id)
      .field('mode', 'FLEXIBLE_MAPPING')
      .attach('file', Buffer.from(unmappedCsv, 'utf-8'), {
        filename: 'unmapped.csv',
        contentType: 'text/csv'
      });
    expect(preview2.status).toBe(201);
    expect(preview2.body.data.summary.invalid).toBe(1);

    const remapRes = await request(app)
      .patch(`/api/v1/students/import/${preview2.body.data.jobId}/mapping`)
      .set('Authorization', `Bearer ${token1}`)
      .send({
        columnMapping: {
          fullName: 'ColA',
          phone: 'ColB',
          guardianName: 'ColC',
          guardianPhone: 'ColD',
          role: 'ColA'
        }
      });
    expect(remapRes.status).toBe(200);
    expect(remapRes.body.data.columnMapping.role).toBeUndefined();
    expect(remapRes.body.data.summary.valid).toBe(1);
  });
});
