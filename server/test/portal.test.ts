import argon2 from 'argon2';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { AssessmentModel } from '../src/models/Assessment.js';
import { AttendanceRecordModel } from '../src/models/AttendanceRecord.js';
import { AttendanceSessionModel } from '../src/models/AttendanceSession.js';
import { ClassBatchModel } from '../src/models/ClassBatch.js';
import { ClassworkTaskModel } from '../src/models/ClassworkTask.js';
import { StudentFeedbackModel } from '../src/models/StudentFeedback.js';
import { StudentMarkModel } from '../src/models/StudentMark.js';
import { StudyMaterialModel } from '../src/models/StudyMaterial.js';
import { SubjectModel } from '../src/models/Subject.js';
import { UserModel } from '../src/models/User.js';
import { provisionOwnerAccount } from '../src/modules/auth/auth.service.js';
import { assignStudentFee } from '../src/modules/fees/fee.service.js';
import { recordPayment } from '../src/modules/payments/payment.service.js';
import { createStudent } from '../src/modules/students/student.service.js';
import { clearTestDatabase, setupTestDatabase, teardownTestDatabase } from './setup.js';

describe('Unified Encapsulated Portal (/api/v1/portal/*)', () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('serves identical unified portal endpoints for student and parent while restricting fees & payment to parent', async () => {
    const app = createApp();
    const adminHash = await argon2.hash('SuperAdmin!2026', { type: argon2.argon2id });
    const admin = await UserModel.create({
      name: 'Admin',
      email: 'admin-unified@keyspex.test',
      passwordHash: adminHash,
      role: 'SUPER_ADMIN',
      instituteId: null,
      status: 'ACTIVE'
    });

    const provisioned = await provisionOwnerAccount({
      actorUserId: admin._id.toString(),
      ownerName: 'Owner Unified',
      ownerEmail: 'owner-unified@keyspex.test',
      password: 'OwnerPass!2026',
      instituteName: 'Keyspex Academy',
      initialBranch: { name: 'Main', code: 'MAIN', address: 'Pune' }
    });

    const ownerLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'owner-unified@keyspex.test', password: 'OwnerPass!2026' });
    const ownerToken = ownerLogin.body.data.accessToken as string;
    const branchId = provisioned.initialBranch!.id;

    const [batch, math] = await Promise.all([
      ClassBatchModel.create({
        instituteId: provisioned.institute.id,
        branchId,
        name: 'Batch Unified',
        code: 'BU',
        status: 'ACTIVE'
      }),
      SubjectModel.create({
        instituteId: provisioned.institute.id,
        name: 'Mathematics',
        code: 'MATH',
        status: 'ACTIVE'
      })
    ]);

    const student = await createStudent({
      instituteId: provisioned.institute.id,
      actorUserId: provisioned.owner.id,
      branchId,
      classBatchId: batch._id.toString(),
      studentCode: 'KSPX-5001',
      fullName: 'Unified Student',
      phone: '+919900055501',
      guardianName: 'Unified Parent',
      guardianPhone: '+919800055501',
      guardianRelation: 'Mother'
    });

    const [stuCredRes, parCredRes] = await Promise.all([
      request(app)
        .post(`/api/v1/students/${student.id}/credentials`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ sendVia: 'NONE' }),
      request(app)
        .post(`/api/v1/students/${student.id}/parent-credentials`)
        .set('Authorization', `Bearer ${ownerToken}`)
        .send({ sendVia: 'NONE' })
    ]);

    const stuTemp = stuCredRes.body.data.temporaryCredentialNotice.temporaryPassword as string;
    const parTemp = parCredRes.body.data.temporaryCredentialNotice.temporaryPassword as string;

    const [stuLogin, parLogin] = await Promise.all([
      request(app).post('/api/v1/auth/login').send({ identifier: 'KSPX-5001', password: stuTemp }),
      request(app).post('/api/v1/auth/login').send({ identifier: 'KSPX-P-0001', password: parTemp })
    ]);

    const stuPwd = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${stuLogin.body.data.accessToken as string}`)
      .send({ currentPassword: stuTemp, newPassword: 'StudentPass!2026' });
    const parPwd = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${parLogin.body.data.accessToken as string}`)
      .send({ currentPassword: parTemp, newPassword: 'ParentPass!2026' });

    const studentToken = stuPwd.body.data.accessToken as string;
    const parentToken = parPwd.body.data.accessToken as string;

    const todayDate = new Date();
    const todayKey = todayDate.toISOString().slice(0, 10);
    const monthKey = todayKey.slice(0, 7);

    const session = await AttendanceSessionModel.create({
      instituteId: provisioned.institute.id,
      branchId,
      classBatchId: batch._id,
      dateKey: todayKey,
      sessionDate: todayDate,
      markedByUserId: provisioned.owner.id,
      status: 'SUBMITTED'
    });

    await AttendanceRecordModel.create({
      instituteId: provisioned.institute.id,
      branchId,
      classBatchId: batch._id,
      sessionId: session._id,
      studentId: student.id,
      dateKey: todayKey,
      sessionDate: todayDate,
      status: 'PRESENT',
      markedByUserId: provisioned.owner.id
    });

    const exam = await AssessmentModel.create({
      instituteId: provisioned.institute.id,
      branchId,
      classBatchId: batch._id,
      subjectId: math._id,
      title: 'Calculus Quiz',
      examType: 'QUIZ',
      examDate: todayDate,
      maxMarks: 50,
      status: 'PUBLISHED',
      createdByUserId: provisioned.owner.id
    });

    await Promise.all([
      StudentMarkModel.create({
        instituteId: provisioned.institute.id,
        branchId,
        assessmentId: exam._id,
        studentId: student.id,
        obtainedMarks: 45,
        isAbsent: false
      }),
      ClassworkTaskModel.create({
        instituteId: provisioned.institute.id,
        branchId,
        classBatchId: batch._id,
        subjectId: math._id,
        createdByUserId: provisioned.owner.id,
        taskType: 'HOMEWORK',
        title: 'Derivatives Worksheet',
        description: 'Complete problems 1-15',
        assignedDateKey: todayKey,
        assignedDate: todayDate,
        dueDateKey: todayKey,
        dueDate: todayDate
      }),
      StudyMaterialModel.create({
        instituteId: provisioned.institute.id,
        branchId,
        classBatchId: batch._id,
        subjectId: math._id,
        uploadedByUserId: provisioned.owner.id,
        title: 'Calculus Summary Note',
        materialType: 'NOTE',
        contentText: 'Chain rule and product rule notes.'
      }),
      StudentFeedbackModel.create([
        {
          instituteId: provisioned.institute.id,
          branchId,
          studentId: student.id,
          classBatchId: batch._id,
          subjectId: math._id,
          authorUserId: provisioned.owner.id,
          authorRole: 'OWNER',
          category: 'ACADEMIC',
          sentiment: 'POSITIVE',
          title: 'Shared Review',
          comment: 'Visible to both student and parent.',
          visibility: 'PARENT_AND_STUDENT',
          publishedAt: todayDate
        },
        {
          instituteId: provisioned.institute.id,
          branchId,
          studentId: student.id,
          classBatchId: batch._id,
          subjectId: math._id,
          authorUserId: provisioned.owner.id,
          authorRole: 'OWNER',
          category: 'BEHAVIOR',
          sentiment: 'NEEDS_ATTENTION',
          title: 'Parent Only Note',
          comment: 'Visible only to parent.',
          visibility: 'PARENT_ONLY',
          publishedAt: todayDate
        }
      ])
    ]);

    const fee = await assignStudentFee({
      instituteId: provisioned.institute.id,
      actorUserId: provisioned.owner.id,
      studentId: student.id,
      sourceType: 'CUSTOM',
      title: 'Term Fee',
      totalAmountPaise: 500000,
      paymentMode: 'FULL',
      dueDate: new Date(Date.now() + 86400000)
    });

    const payment = await recordPayment({
      instituteId: provisioned.institute.id,
      actorUserId: provisioned.owner.id,
      studentFeeId: fee.id,
      amountPaise: 200000,
      method: 'UPI',
      idempotencyKey: 'unified-pay-1'
    });

    const [stuCtx, parCtx] = await Promise.all([
      request(app).get('/api/v1/portal/context').set('Authorization', `Bearer ${studentToken}`),
      request(app).get('/api/v1/portal/context').set('Authorization', `Bearer ${parentToken}`)
    ]);

    expect(stuCtx.status).toBe(200);
    expect(stuCtx.body.data.capabilities).toEqual({ canPayFees: false, hasChildSwitcher: false });
    expect(parCtx.status).toBe(200);
    expect(parCtx.body.data.capabilities).toEqual({ canPayFees: true, hasChildSwitcher: true });

    const [stuHome, parHome] = await Promise.all([
      request(app).get('/api/v1/portal/home').set('Authorization', `Bearer ${studentToken}`),
      request(app)
        .get(`/api/v1/portal/home?studentId=${student.id}`)
        .set('Authorization', `Bearer ${parentToken}`)
    ]);

    expect(stuHome.status).toBe(200);
    expect(stuHome.body.data.feeSummary).toBeNull();
    expect(stuHome.body.data.recentMaterials).toHaveLength(1);
    expect(stuHome.body.data.todayAttendance.status).toBe('PRESENT');

    expect(parHome.status).toBe(200);
    expect(parHome.body.data.feeSummary.outstandingPaise).toBe(300000);
    expect(parHome.body.data.recentMaterials).toHaveLength(1);
    expect(parHome.body.data.todayAttendance.status).toBe('PRESENT');

    const [stuCal, parCal] = await Promise.all([
      request(app)
        .get(`/api/v1/portal/calendar?month=${monthKey}`)
        .set('Authorization', `Bearer ${studentToken}`),
      request(app)
        .get(`/api/v1/portal/calendar?month=${monthKey}&studentId=${student.id}`)
        .set('Authorization', `Bearer ${parentToken}`)
    ]);
    expect(stuCal.status).toBe(200);
    expect(parCal.status).toBe(200);
    expect(stuCal.body.data.summary.present).toBe(1);
    expect(stuCal.body.data.tasks).toHaveLength(1);
    expect(parCal.body.data.tasks).toHaveLength(1);

    const [stuReviews, parReviews, stuNotes, parNotes] = await Promise.all([
      request(app).get('/api/v1/portal/reviews').set('Authorization', `Bearer ${studentToken}`),
      request(app)
        .get(`/api/v1/portal/reviews?studentId=${student.id}`)
        .set('Authorization', `Bearer ${parentToken}`),
      request(app).get('/api/v1/portal/materials').set('Authorization', `Bearer ${studentToken}`),
      request(app)
        .get(`/api/v1/portal/materials?studentId=${student.id}`)
        .set('Authorization', `Bearer ${parentToken}`)
    ]);

    expect(stuReviews.body.data.items).toHaveLength(1);
    expect(stuReviews.body.data.items[0].title).toBe('Shared Review');
    expect(parReviews.body.data.items).toHaveLength(2);
    expect(stuNotes.body.data.items).toHaveLength(1);
    expect(parNotes.body.data.items).toHaveLength(1);

    const [stuFees, parFees, stuReceipt, parReceipt] = await Promise.all([
      request(app).get('/api/v1/portal/fees').set('Authorization', `Bearer ${studentToken}`),
      request(app)
        .get(`/api/v1/portal/fees?studentId=${student.id}`)
        .set('Authorization', `Bearer ${parentToken}`),
      request(app)
        .get(`/api/v1/portal/payments/${payment.body.data.id}/receipt`)
        .set('Authorization', `Bearer ${studentToken}`),
      request(app)
        .get(`/api/v1/portal/payments/${payment.body.data.id}/receipt?studentId=${student.id}`)
        .set('Authorization', `Bearer ${parentToken}`)
    ]);

    expect(stuFees.status).toBe(403);
    expect(stuFees.body.error.code).toBe('FEES_PARENT_ONLY');
    expect(stuReceipt.status).toBe(403);
    expect(parFees.status).toBe(200);
    expect(parFees.body.data.summary.outstandingPaise).toBe(300000);
    expect(parReceipt.status).toBe(200);
    expect(parReceipt.body.data.amountPaise).toBe(200000);
  });
});
