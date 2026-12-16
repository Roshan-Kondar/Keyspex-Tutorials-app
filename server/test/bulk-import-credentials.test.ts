import argon2 from 'argon2';
import ExcelJS from 'exceljs';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { ClassBatchModel } from '../src/models/ClassBatch.js';
import { StudentModel } from '../src/models/Student.js';
import { UserModel } from '../src/models/User.js';
import { provisionOwnerAccount } from '../src/modules/auth/auth.service.js';
import { clearTestDatabase, setupTestDatabase, teardownTestDatabase } from './setup.js';

async function setupImportScenario() {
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

  const owner = await provisionOwnerAccount({
    actorUserId: superAdmin._id.toString(),
    ownerName: 'Institute Owner',
    ownerEmail: 'owner@keyspex.test',
    password: 'OwnerPass!2026',
    instituteName: 'Keyspex Tutorials',
    initialBranch: { name: 'Main Branch', code: 'MAIN', address: 'Pune' }
  });

  const ownerLogin = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'owner@keyspex.test', password: 'OwnerPass!2026' });
  const ownerToken = ownerLogin.body.data.accessToken as string;
  const branchId = owner.initialBranch!.id;

  const [subMath, batchA, batchB] = await Promise.all([
    request(app)
      .post('/api/v1/subjects')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Mathematics', code: 'MATH10' }),
    request(app)
      .post('/api/v1/classes')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ branchId, name: 'Batch 10A', code: '10A' }),
    request(app)
      .post('/api/v1/classes')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ branchId, name: 'Batch 10B', code: '10B' })
  ]);

  const teacherRes = await request(app)
    .post('/api/v1/teachers')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({
      name: 'Prof. Arjun Mehta',
      email: 'arjun@keyspex.test',
      branchIds: [branchId]
    });

  await request(app)
    .post(`/api/v1/teachers/${teacherRes.body.data.teacher.id}/assignments`)
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({
      assignments: [
        {
          branchId,
          classBatchId: batchA.body.data.id,
          subjectId: subMath.body.data.id
        }
      ]
    });

  const teacherLogin = await request(app).post('/api/v1/auth/login').send({
    identifier: teacherRes.body.data.temporaryCredentialNotice.loginId,
    password: teacherRes.body.data.temporaryCredentialNotice.temporaryPassword
  });

  return {
    app,
    ownerToken,
    teacherToken: teacherLogin.body.data.accessToken as string,
    branchId,
    batchAId: batchA.body.data.id as string,
    batchBId: batchB.body.data.id as string
  };
}

describe('Bulk Excel/CSV Import — Unique Student, Parent & Teacher Credentials', () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('auto-provisions unique Student and shared-guardian Parent credentials on Owner import and allows credentials.csv export', async () => {
    const { app, ownerToken, branchId, batchAId } = await setupImportScenario();

    const csv = [
      'fullName,phone,guardianName,guardianPhone,guardianRelation,classBatchCode',
      'Rohan Patil,+919811100001,Suresh Patil,+919822200001,Father,10A',
      'Sneha Patil,+919811100002,Suresh Patil,+919822200001,Father,10A',
      'Meera Joshi,+919811100003,Kavita Joshi,+919822200002,Mother,10A'
    ].join('\n');

    const preview = await request(app)
      .post('/api/v1/students/import/preview')
      .set('Authorization', `Bearer ${ownerToken}`)
      .field('branchId', branchId)
      .field('importType', 'STUDENT')
      .attach('file', Buffer.from(csv, 'utf-8'), {
        filename: 'class-roster.csv',
        contentType: 'text/csv'
      });

    expect(preview.status).toBe(201);
    expect(preview.body.data.summary.valid).toBe(3);

    const jobId = preview.body.data.jobId as string;
    const confirm = await request(app)
      .post('/api/v1/students/import/confirm')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('Idempotency-Key', 'bulk-cred-001')
      .send({ jobId });

    expect(confirm.status).toBe(200);
    expect(confirm.body.data.summary.created).toBe(3);
    expect(confirm.body.data.summary.studentCredentialsCreated).toBe(3);
    // Rohan & Sneha share Suresh Patil's phone -> 2 unique Parent accounts total!
    expect(confirm.body.data.summary.parentCredentialsCreated).toBe(2);

    // Owner downloads generated credentials CSV
    const credsCsv = await request(app)
      .get(`/api/v1/students/import/${jobId}/credentials.csv`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(credsCsv.status).toBe(200);
    expect(credsCsv.text).toContain('Rohan Patil');
    expect(credsCsv.text).toContain('Suresh Patil');
    expect(credsCsv.text).toContain('KSPX-P-');

    // Verify imported student & parent appear in Owner User Management with decrypted passwords and can log in
    const vaultRes = await request(app)
      .get('/api/v1/owner/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .query({ role: 'STUDENT', search: 'Meera Joshi' });
    expect(vaultRes.status).toBe(200);
    const meeraUser = vaultRes.body.data.items[0];
    expect(meeraUser.loginId).toBeTruthy();
    expect(meeraUser.password).toBeTruthy();

    const meeraLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: meeraUser.loginId, password: meeraUser.password });
    expect(meeraLogin.status).toBe(200);
    expect(meeraLogin.body.data.user.role).toBe('STUDENT');

    const parentVault = await request(app)
      .get('/api/v1/owner/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .query({ role: 'PARENT', search: 'Suresh Patil' });
    expect(parentVault.status).toBe(200);
    expect(parentVault.body.data.items[0].linkedStudents).toHaveLength(2);
    expect(batchAId).toBeTruthy();
  });

  it('imports Teachers via Excel (.xlsx) on Owner side with unique KSPX-T-XXXX credentials', async () => {
    const { app, ownerToken, branchId } = await setupImportScenario();

    const tplRes = await request(app)
      .get('/api/v1/students/import/template?format=xlsx&importType=TEACHER')
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(tplRes.status).toBe(200);

    const wb = new ExcelJS.Workbook();
    const sheet = wb.addWorksheet('Teachers');
    sheet.addRow(['fullName', 'email', 'phone', 'qualification', 'branchCodes']);
    sheet.addRow(['Prof. Neha Verma', 'neha.v@keyspex.test', '+919833300001', 'M.Sc Chem', 'MAIN']);
    sheet.addRow(['Prof. Kabir Sen', 'kabir.s@keyspex.test', '+919833300002', 'B.Tech', '']);
    sheet.addRow(['Prof. Duplicate', 'arjun@keyspex.test', '+919833300003', 'PhD', '']);
    const buf = Buffer.from(await wb.xlsx.writeBuffer());

    const preview = await request(app)
      .post('/api/v1/students/import/preview')
      .set('Authorization', `Bearer ${ownerToken}`)
      .field('branchId', branchId)
      .field('importType', 'TEACHER')
      .attach('file', buf, {
        filename: 'teachers.xlsx',
        contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      });

    expect(preview.status).toBe(201);
    expect(preview.body.data.summary.valid).toBe(2);
    expect(preview.body.data.summary.duplicate).toBe(1);

    const jobId = preview.body.data.jobId as string;
    const confirm = await request(app)
      .post('/api/v1/students/import/confirm')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('Idempotency-Key', 'bulk-teacher-001')
      .send({ jobId });

    expect(confirm.status).toBe(200);
    expect(confirm.body.data.summary.created).toBe(2);
    expect(confirm.body.data.summary.teacherCredentialsCreated).toBe(2);

    const vaultTeachers = await request(app)
      .get('/api/v1/owner/users')
      .set('Authorization', `Bearer ${ownerToken}`)
      .query({ role: 'TEACHER', search: 'neha.v@keyspex.test' });
    expect(vaultTeachers.status).toBe(200);
    const neha = vaultTeachers.body.data.items[0];
    expect(neha.loginId).toMatch(/^KSPX-T-/);
    expect(neha.password).toBeTruthy();

    const nehaLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: neha.loginId, password: neha.password });
    expect(nehaLogin.status).toBe(200);
    expect(nehaLogin.body.data.user.role).toBe('TEACHER');
  });

  it('allows Teachers to bulk-import 105+ students into their assigned batch, creates unique credentials, and blocks unassigned batches or Owner password exports', async () => {
    const { app, ownerToken, teacherToken, batchAId, batchBId } = await setupImportScenario();

    // Teacher blocked from unassigned batchB
    const forbiddenPreview = await request(app)
      .post('/api/v1/teacher/students/import/preview')
      .set('Authorization', `Bearer ${teacherToken}`)
      .field('classBatchId', batchBId)
      .attach('file', Buffer.from('fullName,phone,guardianName,guardianPhone\nTest,9800000001,Parent,9800000002', 'utf-8'), {
        filename: 'bad.csv',
        contentType: 'text/csv'
      });
    expect(forbiddenPreview.status).toBe(403);

    // Teacher imports 105 students into assigned batchA in one batch
    const rows = ['fullName,phone,guardianName,guardianPhone'];
    for (let i = 1; i <= 105; i += 1) {
      const suffix = String(i).padStart(4, '0');
      rows.push(
        `Student ${suffix},+9197000${suffix},Parent ${suffix},+9196000${suffix}`
      );
    }

    const preview = await request(app)
      .post('/api/v1/teacher/students/import/preview')
      .set('Authorization', `Bearer ${teacherToken}`)
      .field('classBatchId', batchAId)
      .attach('file', Buffer.from(rows.join('\n'), 'utf-8'), {
        filename: 'batch10a-105.csv',
        contentType: 'text/csv'
      });

    expect(preview.status).toBe(201);
    expect(preview.body.data.summary.valid).toBe(105);

    const jobId = preview.body.data.jobId as string;
    const confirm = await request(app)
      .post('/api/v1/teacher/students/import/confirm')
      .set('Authorization', `Bearer ${teacherToken}`)
      .set('Idempotency-Key', 'teacher-bulk-105')
      .send({ jobId });

    expect(confirm.status).toBe(200);
    expect(confirm.body.data.summary.created).toBe(105);
    expect(confirm.body.data.summary.studentCredentialsCreated).toBe(105);
    expect(confirm.body.data.summary.parentCredentialsCreated).toBe(105);

    const countInBatch = await StudentModel.countDocuments({ classBatchId: batchAId });
    expect(countInBatch).toBe(105);

    // Teacher CANNOT access Owner credentials export or Teacher import endpoint
    const blockedCredExport = await request(app)
      .get(`/api/v1/students/import/${jobId}/credentials.csv`)
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(blockedCredExport.status).toBe(403);

    // Owner CAN view & export the credentials of those 105 students + 105 parents
    const ownerCredCsv = await request(app)
      .get(`/api/v1/students/import/${jobId}/credentials.csv`)
      .set('Authorization', `Bearer ${ownerToken}`);
    expect(ownerCredCsv.status).toBe(200);
    expect(ownerCredCsv.text).toContain('Student 0105');
    expect(ownerCredCsv.text).toContain('Parent 0105');
  });

  it('automatically creates missing classes/batches mentioned in CSV and reuses existing ones by name or code', async () => {
    const { app, ownerToken, branchId, batchAId } = await setupImportScenario();

    const csv = [
      'Student Name,Mobile,Guardian Name,Guardian Phone,Class',
      'Karan Deshmukh,+919844400001,Mohan Deshmukh,+919855500001,Class 11 Science',
      'Diya Kulkarni,+919844400002,Sneha Kulkarni,+919855500002,Class 11 Science',
      'Riya Bansal,+919844400003,Rajesh Bansal,+919855500003,12-COMM',
      'Dev Patel,+919844400004,Nitin Patel,+919855500004,Batch 10A',
      'Bad Student,12,Bad Parent,+919855500005,SHOULD-NOT-CREATE'
    ].join('\n');

    const preview = await request(app)
      .post('/api/v1/students/import/preview')
      .set('Authorization', `Bearer ${ownerToken}`)
      .field('branchId', branchId)
      .field('importType', 'STUDENT')
      .attach('file', Buffer.from(csv, 'utf-8'), {
        filename: 'auto-classes.csv',
        contentType: 'text/csv'
      });

    expect(preview.status).toBe(201);
    expect(preview.body.data.summary.valid).toBe(4);
    expect(preview.body.data.summary.invalid).toBe(1);
    expect(preview.body.data.classesToCreate).toEqual([
      { code: 'CLASS-11-SCIENCE', name: 'Class 11 Science' },
      { code: '12-COMM', name: '12-COMM' }
    ]);

    const jobId = preview.body.data.jobId as string;
    const confirm = await request(app)
      .post('/api/v1/students/import/confirm')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('Idempotency-Key', 'auto-class-001')
      .send({ jobId });

    expect(confirm.status).toBe(200);
    expect(confirm.body.data.summary.created).toBe(4);
    expect(confirm.body.data.summary.classesCreated).toBe(2);

    const sciBatch = await ClassBatchModel.findOne({
      branchId,
      code: 'CLASS-11-SCIENCE'
    }).lean();
    expect(sciBatch).toBeTruthy();
    expect(sciBatch?.name).toBe('Class 11 Science');
    expect(sciBatch?.status).toBe('ACTIVE');

    const commBatch = await ClassBatchModel.findOne({ branchId, code: '12-COMM' }).lean();
    expect(commBatch).toBeTruthy();

    const shouldNotExist = await ClassBatchModel.findOne({
      branchId,
      code: 'SHOULD-NOT-CREATE'
    }).lean();
    expect(shouldNotExist).toBeNull();

    const [karan, diya, riya, dev] = await Promise.all([
      StudentModel.findOne({ fullName: 'Karan Deshmukh' }).lean(),
      StudentModel.findOne({ fullName: 'Diya Kulkarni' }).lean(),
      StudentModel.findOne({ fullName: 'Riya Bansal' }).lean(),
      StudentModel.findOne({ fullName: 'Dev Patel' }).lean()
    ]);

    expect(karan?.classBatchId?.toString()).toBe(sciBatch!._id.toString());
    expect(diya?.classBatchId?.toString()).toBe(sciBatch!._id.toString());
    expect(riya?.classBatchId?.toString()).toBe(commBatch!._id.toString());
    expect(dev?.classBatchId?.toString()).toBe(batchAId);

    // Every class starts its own student login ID sequence from 001 independently of CSV row order
    expect(karan?.studentCode).toBe('KSPX-CLASS-11-SCIENCE-001');
    expect(diya?.studentCode).toBe('KSPX-CLASS-11-SCIENCE-002');
    expect(riya?.studentCode).toBe('KSPX-12-COMM-001');
    expect(dev?.studentCode).toBe('KSPX-10A-001');

    const [karanUser, riyaUser, devUser] = await Promise.all([
      UserModel.findById(karan?.userId).lean(),
      UserModel.findById(riya?.userId).lean(),
      UserModel.findById(dev?.userId).lean()
    ]);
    expect(karanUser?.loginId).toBe('KSPX-CLASS-11-SCIENCE-001');
    expect(riyaUser?.loginId).toBe('KSPX-12-COMM-001');
    expect(devUser?.loginId).toBe('KSPX-10A-001');

    // Second CSV / manual creation continues each class sequence independently (e.g. Nursery & Class 3 start at 001; Class 11 gets 003)
    const interleavedCsv = [
      'Student Name,Mobile,Guardian Name,Guardian Phone,Class',
      'Aarav Sharma,+919866600001,Parent Sharma,+919877700001,NURSERY',
      'Anaya Sharma,+919866600002,Parent Sharma,+919877700001,CLASS 3',
      'Vivaan Patil,+919866600003,Parent Patil,+919877700002,JR. KG',
      'Kabir Verma,+919866600004,Parent Verma,+919877700003,NURSERY',
      'Meera Rao,+919866600005,Parent Rao,+919877700004,Class 11 Science'
    ].join('\n');

    const prev2 = await request(app)
      .post('/api/v1/students/import/preview')
      .set('Authorization', `Bearer ${ownerToken}`)
      .field('branchId', branchId)
      .field('importType', 'STUDENT')
      .attach('file', Buffer.from(interleavedCsv, 'utf-8'), {
        filename: 'interleaved.csv',
        contentType: 'text/csv'
      });
    expect(prev2.status).toBe(201);
    const conf2 = await request(app)
      .post('/api/v1/students/import/confirm')
      .set('Authorization', `Bearer ${ownerToken}`)
      .set('Idempotency-Key', 'auto-class-002')
      .send({ jobId: prev2.body.data.jobId });
    expect(conf2.status).toBe(200);

    const [aarav, anaya, vivaan, kabir, meera] = await Promise.all([
      StudentModel.findOne({ fullName: 'Aarav Sharma' }).lean(),
      StudentModel.findOne({ fullName: 'Anaya Sharma' }).lean(),
      StudentModel.findOne({ fullName: 'Vivaan Patil' }).lean(),
      StudentModel.findOne({ fullName: 'Kabir Verma' }).lean(),
      StudentModel.findOne({ fullName: 'Meera Rao' }).lean()
    ]);
    expect(aarav?.studentCode).toBe('KSPX-NURSERY-001');
    expect(anaya?.studentCode).toBe('KSPX-CLASS-3-001');
    expect(vivaan?.studentCode).toBe('KSPX-JR-KG-001');
    expect(kabir?.studentCode).toBe('KSPX-NURSERY-002');
    expect(meera?.studentCode).toBe('KSPX-CLASS-11-SCIENCE-003');
  });
});
