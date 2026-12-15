import argon2 from 'argon2';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { AssessmentModel } from '../src/models/Assessment.js';
import { ClassBatchModel } from '../src/models/ClassBatch.js';
import { ClassworkTaskModel } from '../src/models/ClassworkTask.js';
import { StudentMarkModel } from '../src/models/StudentMark.js';
import { StudyMaterialModel } from '../src/models/StudyMaterial.js';
import { SubjectModel } from '../src/models/Subject.js';
import { UserModel } from '../src/models/User.js';
import { provisionOwnerAccount } from '../src/modules/auth/auth.service.js';
import { assignStudentFee } from '../src/modules/fees/fee.service.js';
import { createStudent } from '../src/modules/students/student.service.js';
import { resolveStorageProvider } from '../src/services/storage/storage.provider.js';
import { clearTestDatabase, setupTestDatabase, teardownTestDatabase } from './setup.js';

describe('Phase S1 & S2 — Student Credentials, Portal APIs & Isolation', () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('provisions student credentials, forces password change, isolates student data, and serves authorized downloads', async () => {
    const app = createApp();

    const adminHash = await argon2.hash('SuperAdmin!2026', { type: argon2.argon2id });
    const admin = await UserModel.create({
      name: 'Admin',
      email: 'admin@keyspex.test',
      passwordHash: adminHash,
      role: 'SUPER_ADMIN',
      instituteId: null,
      status: 'ACTIVE'
    });

    const provisioned = await provisionOwnerAccount({
      actorUserId: admin._id.toString(),
      ownerName: 'Owner One',
      ownerEmail: 'owner1@keyspex.test',
      password: 'OwnerPass!2026',
      instituteName: 'Keyspex Academy',
      initialBranch: {
        name: 'Main',
        code: 'MAIN',
        address: 'Pune'
      }
    });

    const ownerLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'owner1@keyspex.test', password: 'OwnerPass!2026' });
    expect(ownerLogin.status).toBe(200);
    const ownerToken = ownerLogin.body.data.accessToken as string;
    const branchId = provisioned.initialBranch!.id;

    const [batchA, batchB, physics] = await Promise.all([
      ClassBatchModel.create({
        instituteId: provisioned.institute.id,
        branchId,
        name: 'Batch A',
        code: 'BA',
        status: 'ACTIVE'
      }),
      ClassBatchModel.create({
        instituteId: provisioned.institute.id,
        branchId,
        name: 'Batch B',
        code: 'BB',
        status: 'ACTIVE'
      }),
      SubjectModel.create({
        instituteId: provisioned.institute.id,
        name: 'Physics',
        code: 'PHY',
        status: 'ACTIVE'
      })
    ]);

    const studentA = await createStudent({
      instituteId: provisioned.institute.id,
      actorUserId: provisioned.owner.id,
      branchId,
      classBatchId: batchA._id.toString(),
      studentCode: 'KSPX-1001',
      fullName: 'Student A',
      phone: '+919900001111',
      guardianName: 'Parent A',
      guardianPhone: '+919900001112'
    });

    const studentB = await createStudent({
      instituteId: provisioned.institute.id,
      actorUserId: provisioned.owner.id,
      branchId,
      classBatchId: batchB._id.toString(),
      studentCode: 'KSPX-1002',
      fullName: 'Student B',
      phone: '+919900002221',
      guardianName: 'Parent B',
      guardianPhone: '+919900002222'
    });

    const credA = await request(app)
      .post(`/api/v1/students/${studentA.id}/credentials`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ sendVia: 'SMS' });
    expect(credA.status).toBe(200);
    const tempPassA = credA.body.data.temporaryCredentialNotice.temporaryPassword as string;

    const credB = await request(app)
      .post(`/api/v1/students/${studentB.id}/credentials`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ sendVia: 'NONE' });
    expect(credB.status).toBe(200);
    const tempPassB = credB.body.data.temporaryCredentialNotice.temporaryPassword as string;

    // Student A logs in using Student Code (case-insensitive)
    const loginA = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'kspx-1001', password: tempPassA });
    expect(loginA.status).toBe(200);
    expect(loginA.body.data.user.mustChangePassword).toBe(true);
    let tokenA = loginA.body.data.accessToken as string;

    // Student A cannot access Owner endpoints
    const forbiddenOwner = await request(app)
      .get('/api/v1/students')
      .set('Authorization', `Bearer ${tokenA}`);
    expect(forbiddenOwner.status).toBe(403);

    // Student A changes password
    const changed = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${tokenA}`)
      .send({ currentPassword: tempPassA, newPassword: 'StudentNewPass!2026' });
    expect(changed.status).toBe(200);
    expect(changed.body.data.user.mustChangePassword).toBe(false);
    tokenA = changed.body.data.accessToken as string;

    const loginB = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'KSPX-1002', password: tempPassB });
    expect(loginB.status).toBe(200);
    const tokenB = loginB.body.data.accessToken as string;

    const pubTest = await AssessmentModel.create({
      instituteId: provisioned.institute.id,
      branchId,
      classBatchId: batchA._id,
      subjectId: physics._id,
      title: 'Test 1',
      examType: 'CLASS_TEST',
      examDate: new Date(),
      maxMarks: 50,
      status: 'PUBLISHED',
      createdByUserId: provisioned.owner.id
    });
    const draftTest = await AssessmentModel.create({
      instituteId: provisioned.institute.id,
      branchId,
      classBatchId: batchA._id,
      subjectId: physics._id,
      title: 'Draft Test',
      examType: 'CLASS_TEST',
      examDate: new Date(),
      maxMarks: 50,
      status: 'DRAFT',
      createdByUserId: provisioned.owner.id
    });

    await StudentMarkModel.create([
      {
        instituteId: provisioned.institute.id,
        branchId,
        assessmentId: pubTest._id,
        studentId: studentA.id,
        obtainedMarks: 40,
        isAbsent: false
      },
      {
        instituteId: provisioned.institute.id,
        branchId,
        assessmentId: draftTest._id,
        studentId: studentA.id,
        obtainedMarks: 49,
        isAbsent: false
      }
    ]);

    const storage = resolveStorageProvider('local');
    const storedPdf = await storage.putObject({
      key: 'test/sample-notes.pdf',
      buffer: Buffer.from('%PDF-1.4\n%test', 'utf8'),
      mimeType: 'application/pdf'
    });

    try {
      const matA = await StudyMaterialModel.create({
        instituteId: provisioned.institute.id,
        branchId,
        classBatchId: batchA._id,
        subjectId: physics._id,
        uploadedByUserId: provisioned.owner.id,
        title: 'Batch A PDF',
        materialType: 'PDF',
        storageKey: storedPdf.key,
        fileName: 'sample-notes.pdf',
        mimeType: 'application/pdf',
        fileSizeBytes: storedPdf.sizeBytes
      });

      await expect(storage.getObjectStream('../../.env')).rejects.toThrow();

      // Student A sees only published marks (40/50 -> 80%)
      const marksA = await request(app)
        .get('/api/v1/student/marks')
        .set('Authorization', `Bearer ${tokenA}`);
      expect(marksA.status).toBe(200);
      expect(marksA.body.data.items).toHaveLength(1);
      expect(marksA.body.data.summary.averagePercent).toBe(80);

      // Student B (Batch B) cannot see or download Batch A material
      const matsB = await request(app)
        .get('/api/v1/student/materials')
        .set('Authorization', `Bearer ${tokenB}`);
      expect(matsB.status).toBe(200);
      expect(matsB.body.data.items).toHaveLength(0);

      const downloadB = await request(app)
        .get(`/api/v1/student/materials/${matA._id.toString()}/download`)
        .set('Authorization', `Bearer ${tokenB}`);
      expect(downloadB.status).toBe(404);

      // Student A downloads Batch A PDF cleanly
      const downloadA = await request(app)
        .get(`/api/v1/student/materials/${matA._id.toString()}/download`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(downloadA.status).toBe(200);
      expect(downloadA.headers['content-type']).toContain('application/pdf');

      // Fee reminder syncs into Student A in-app notifications (not Student B)
      const feeA = await assignStudentFee({
        instituteId: provisioned.institute.id,
        actorUserId: provisioned.owner.id,
        studentId: studentA.id,
        sourceType: 'CUSTOM',
        title: 'Tuition Fee',
        totalAmountPaise: 500000,
        paymentMode: 'FULL',
        dueDate: new Date(Date.now() + 86400000)
      });

      await request(app)
        .post('/api/v1/notifications/payment-reminders')
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ studentFeeId: feeA.id, channels: ['WHATSAPP'], recipientTargets: ['STUDENT'] });

      const notifsA = await request(app)
        .get('/api/v1/student/notifications')
        .set('Authorization', `Bearer ${tokenA}`);
      expect(notifsA.status).toBe(200);
      expect(notifsA.body.data.unreadCount).toBe(1);
      expect(notifsA.body.data.items[0].upiLink).toContain('upi://pay?');

      const notifId = notifsA.body.data.items[0].id as string;
      const readRes = await request(app)
        .patch(`/api/v1/student/notifications/${notifId}/read`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(readRes.status).toBe(200);
      expect(readRes.body.data.isRead).toBe(true);

      const notifsB = await request(app)
        .get('/api/v1/student/notifications')
        .set('Authorization', `Bearer ${tokenB}`);
      expect(notifsB.status).toBe(200);
      expect(notifsB.body.data.items).toHaveLength(0);

      // Home endpoint returns full summary
      const homeA = await request(app)
        .get('/api/v1/student/home')
        .set('Authorization', `Bearer ${tokenA}`);
      expect(homeA.status).toBe(200);
      expect(homeA.body.data.student.studentCode).toBe('KSPX-1001');
      expect(homeA.body.data.unreadNotificationsCount).toBe(0);

      // Calendar endpoint aggregates published exams, timetable & classwork/homework per batch
      const currentMonthKey = new Date().toISOString().slice(0, 7);
      const todayKey = new Date().toISOString().slice(0, 10);
      await ClassworkTaskModel.create({
        instituteId: provisioned.institute.id,
        branchId,
        classBatchId: batchA._id,
        subjectId: physics._id,
        createdByUserId: provisioned.owner.id,
        taskType: 'HOMEWORK',
        title: 'Kinematics Practice Sheet',
        description: 'Solve Q1 to Q10',
        assignedDateKey: todayKey,
        assignedDate: new Date(),
        dueDateKey: todayKey,
        dueDate: new Date()
      });

      const calA = await request(app)
        .get(`/api/v1/student/calendar?month=${currentMonthKey}`)
        .set('Authorization', `Bearer ${tokenA}`);
      expect(calA.status).toBe(200);
      expect(calA.body.data.month).toBe(currentMonthKey);
      // Only published Test 1, never Draft Test
      expect(calA.body.data.exams).toHaveLength(1);
      expect(calA.body.data.exams[0].title).toBe('Test 1');
      expect(calA.body.data.tasks).toHaveLength(1);
      expect(calA.body.data.tasks[0].taskType).toBe('HOMEWORK');

      const calB = await request(app)
        .get(`/api/v1/student/calendar?month=${currentMonthKey}`)
        .set('Authorization', `Bearer ${tokenB}`);
      expect(calB.status).toBe(200);
      expect(calB.body.data.exams).toHaveLength(0);
      expect(calB.body.data.tasks).toHaveLength(0);
    } finally {
      await storage.deleteObject(storedPdf.key);
    }
  });
});
