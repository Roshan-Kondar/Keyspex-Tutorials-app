import argon2 from 'argon2';
import express from 'express';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { authenticate } from '../src/middleware/auth.js';
import {
  assertParentChildAccess,
  getParentAuth,
  requireParentContext
} from '../src/middleware/authorize.js';
import { errorHandler } from '../src/middleware/errorHandler.js';
import { AssessmentModel } from '../src/models/Assessment.js';
import { AttendanceRecordModel } from '../src/models/AttendanceRecord.js';
import { AttendanceSessionModel } from '../src/models/AttendanceSession.js';
import { ClassBatchModel } from '../src/models/ClassBatch.js';
import { StudentModel } from '../src/models/Student.js';
import { StudentFeedbackModel } from '../src/models/StudentFeedback.js';
import { StudentMarkModel } from '../src/models/StudentMark.js';
import { SubjectModel } from '../src/models/Subject.js';
import { UserModel } from '../src/models/User.js';
import { provisionOwnerAccount } from '../src/modules/auth/auth.service.js';
import { assignStudentFee } from '../src/modules/fees/fee.service.js';
import { recordPayment } from '../src/modules/payments/payment.service.js';
import { createStudent } from '../src/modules/students/student.service.js';
import { assignTeacherSubjects, createTeacher } from '../src/modules/teachers/teacher.service.js';
import { createTimetableEntry } from '../src/modules/timetable/timetable.service.js';
import { clearTestDatabase, setupTestDatabase, teardownTestDatabase } from './setup.js';

describe('Parent Portal — Credentials, GuardianLink, Attendance Calendar, Reviews, Receipts & Notifications', () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('issues parent credentials, auto-links siblings by normalized guardianPhone, forces password change, and enforces child isolation', async () => {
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
      ownerEmail: 'owner-p1@keyspex.test',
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
      .send({ identifier: 'owner-p1@keyspex.test', password: 'OwnerPass!2026' });
    expect(ownerLogin.status).toBe(200);
    const ownerToken = ownerLogin.body.data.accessToken as string;
    const branchId = provisioned.initialBranch!.id;

    const batch = await ClassBatchModel.create({
      instituteId: provisioned.institute.id,
      branchId,
      name: 'Batch A',
      code: 'BA',
      status: 'ACTIVE'
    });

    const sibling1 = await createStudent({
      instituteId: provisioned.institute.id,
      actorUserId: provisioned.owner.id,
      branchId,
      classBatchId: batch._id.toString(),
      studentCode: 'KSPX-2001',
      fullName: 'Sibling One',
      phone: '+919900011111',
      guardianName: 'Rajesh Verma',
      guardianPhone: '+91 98111 22200',
      guardianRelation: 'Father'
    });

    const sibling2 = await createStudent({
      instituteId: provisioned.institute.id,
      actorUserId: provisioned.owner.id,
      branchId,
      classBatchId: batch._id.toString(),
      studentCode: 'KSPX-2002',
      fullName: 'Sibling Two',
      phone: '+919900011112',
      guardianName: 'Rajesh Verma',
      guardianPhone: '9811122200',
      guardianRelation: 'Father'
    });

    const unrelatedStudent = await createStudent({
      instituteId: provisioned.institute.id,
      actorUserId: provisioned.owner.id,
      branchId,
      classBatchId: batch._id.toString(),
      studentCode: 'KSPX-2003',
      fullName: 'Other Student',
      phone: '+919900011113',
      guardianName: 'Other Parent',
      guardianPhone: '+919822233344',
      guardianRelation: 'Mother'
    });

    const credRes = await request(app)
      .post(`/api/v1/students/${sibling1.id}/parent-credentials`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ sendVia: 'SMS' });

    expect(credRes.status).toBe(200);
    expect(credRes.body.data.isReset).toBe(false);
    expect(credRes.body.data.linkedChildrenCount).toBe(2);
    expect(credRes.body.data.temporaryCredentialNotice.loginId).toBe('KSPX-P-0001');
    expect(credRes.body.data.temporaryCredentialNotice.mustChangePassword).toBe(true);
    expect(credRes.body.data.temporaryCredentialNotice.deliveryChannel).toBe('SMS');
    expect(credRes.body.data.temporaryCredentialNotice.deliveryStatus).toBe('SKIPPED_DRY_RUN');
    const tempPass = credRes.body.data.temporaryCredentialNotice.temporaryPassword as string;

    const [detail1, detail2, detail3] = await Promise.all([
      request(app)
        .get(`/api/v1/students/${sibling1.id}`)
        .set('Authorization', `Bearer ${ownerToken}`),
      request(app)
        .get(`/api/v1/students/${sibling2.id}`)
        .set('Authorization', `Bearer ${ownerToken}`),
      request(app)
        .get(`/api/v1/students/${unrelatedStudent.id}`)
        .set('Authorization', `Bearer ${ownerToken}`)
    ]);

    expect(detail1.body.data.student.parentCredentialStatus.provisioned).toBe(true);
    expect(detail1.body.data.student.parentCredentialStatus.loginId).toBe('KSPX-P-0001');
    expect(detail1.body.data.student.parentCredentialStatus.linkedChildrenCount).toBe(2);

    expect(detail2.body.data.student.parentCredentialStatus.provisioned).toBe(true);
    expect(detail2.body.data.student.parentCredentialStatus.loginId).toBe('KSPX-P-0001');
    expect(detail2.body.data.student.parentCredentialStatus.linkedChildrenCount).toBe(2);

    expect(detail3.body.data.student.parentCredentialStatus.provisioned).toBe(false);
    expect(detail3.body.data.student.parentCredentialStatus.loginId).toBeNull();

    const parentLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'kspx-p-0001', password: tempPass });
    expect(parentLogin.status).toBe(200);
    expect(parentLogin.body.data.user.role).toBe('PARENT');
    expect(parentLogin.body.data.user.mustChangePassword).toBe(true);

    let parentAccessToken = parentLogin.body.data.accessToken as string;
    const oldRefreshToken = parentLogin.body.data.refreshToken as string;

    const ownerForbidden = await request(app)
      .get('/api/v1/students')
      .set('Authorization', `Bearer ${parentAccessToken}`);
    expect(ownerForbidden.status).toBe(403);

    const studentForbidden = await request(app)
      .get('/api/v1/student/home')
      .set('Authorization', `Bearer ${parentAccessToken}`);
    expect(studentForbidden.status).toBe(403);

    const pwdRes = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${parentAccessToken}`)
      .send({ currentPassword: tempPass, newPassword: 'ParentNewPass!2026' });
    expect(pwdRes.status).toBe(200);
    expect(pwdRes.body.data.user.mustChangePassword).toBe(false);
    parentAccessToken = pwdRes.body.data.accessToken as string;
    const activeRefreshToken = pwdRes.body.data.refreshToken as string;

    const oldRefreshTry = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: oldRefreshToken });
    expect(oldRefreshTry.status).toBe(401);

    const probeApp = express();
    probeApp.get('/probe/:studentId', authenticate, requireParentContext, async (req, res) => {
      const auth = getParentAuth(req);
      const child = await assertParentChildAccess(auth, String(req.params.studentId));
      res.status(200).json({ success: true, data: { linkedIds: auth.linkedStudentIds, child } });
    });
    probeApp.use(errorHandler);

    const ok1 = await request(probeApp)
      .get(`/probe/${sibling1.id}`)
      .set('Authorization', `Bearer ${parentAccessToken}`);
    expect(ok1.status).toBe(200);
    expect(ok1.body.data.linkedIds).toHaveLength(2);
    expect(ok1.body.data.child.studentCode).toBe('KSPX-2001');

    const ok2 = await request(probeApp)
      .get(`/probe/${sibling2.id}`)
      .set('Authorization', `Bearer ${parentAccessToken}`);
    expect(ok2.status).toBe(200);
    expect(ok2.body.data.child.studentCode).toBe('KSPX-2002');

    const denied = await request(probeApp)
      .get(`/probe/${unrelatedStudent.id}`)
      .set('Authorization', `Bearer ${parentAccessToken}`);
    expect(denied.status).toBe(403);

    await StudentModel.updateOne({ _id: sibling2.id }, { $set: { enrollmentStatus: 'DROPPED' } });
    const droppedRes = await request(probeApp)
      .get(`/probe/${sibling2.id}`)
      .set('Authorization', `Bearer ${parentAccessToken}`);
    expect(droppedRes.status).toBe(403);
    expect(droppedRes.body.error.code).toBe('STUDENT_ENROLLMENT_INACTIVE');

    const resetRes = await request(app)
      .post(`/api/v1/students/${sibling1.id}/parent-credentials`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ sendVia: 'NONE' });
    expect(resetRes.status).toBe(200);
    expect(resetRes.body.data.isReset).toBe(true);
    expect(resetRes.body.data.temporaryCredentialNotice.loginId).toBe('KSPX-P-0001');

    const revokedAfterReset = await request(app)
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: activeRefreshToken });
    expect(revokedAfterReset.status).toBe(401);
  });

  it('serves multi-child home, attendance + exam calendar, reviews, timetable, verified receipts, and guardian notifications while isolating non-linked students', async () => {
    const app = createApp();

    const adminHash = await argon2.hash('SuperAdmin!2026', { type: argon2.argon2id });
    const admin = await UserModel.create({
      name: 'Admin',
      email: 'admin-p2@keyspex.test',
      passwordHash: adminHash,
      role: 'SUPER_ADMIN',
      instituteId: null,
      status: 'ACTIVE'
    });

    const provisioned = await provisionOwnerAccount({
      actorUserId: admin._id.toString(),
      ownerName: 'Owner P2',
      ownerEmail: 'owner-p2@keyspex.test',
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
      .send({ identifier: 'owner-p2@keyspex.test', password: 'OwnerPass!2026' });
    const ownerToken = ownerLogin.body.data.accessToken as string;
    const branchId = provisioned.initialBranch!.id;

    const [batchA, physics] = await Promise.all([
      ClassBatchModel.create({
        instituteId: provisioned.institute.id,
        branchId,
        name: 'Batch A',
        code: 'BA',
        status: 'ACTIVE'
      }),
      SubjectModel.create({
        instituteId: provisioned.institute.id,
        name: 'Physics',
        code: 'PHY',
        status: 'ACTIVE'
      })
    ]);

    const teacher = await createTeacher({
      instituteId: provisioned.institute.id,
      actorUserId: provisioned.owner.id,
      name: 'Dr. Meera Kulkarni',
      email: 'meera-p2@keyspex.test',
      phone: '+919800000199',
      branchIds: [branchId]
    });
    await assignTeacherSubjects({
      instituteId: provisioned.institute.id,
      actorUserId: provisioned.owner.id,
      teacherId: teacher.teacher.id,
      assignments: [
        {
          branchId,
          classBatchId: batchA._id.toString(),
          subjectId: physics._id.toString()
        }
      ]
    });

    await createTimetableEntry({
      instituteId: provisioned.institute.id,
      actorUserId: provisioned.owner.id,
      branchId,
      classBatchId: batchA._id.toString(),
      subjectId: physics._id.toString(),
      teacherId: teacher.teacher.id,
      dayOfWeek: 'MONDAY',
      startTime: '09:00',
      endTime: '10:30',
      room: 'R-101',
      periodLabel: 'Morning',
      effectiveFrom: new Date(Date.now() - 86400000 * 7)
    });

    const child1 = await createStudent({
      instituteId: provisioned.institute.id,
      actorUserId: provisioned.owner.id,
      branchId,
      classBatchId: batchA._id.toString(),
      studentCode: 'KSPX-3001',
      fullName: 'Child One',
      phone: '+919900033301',
      guardianName: 'Parent P2',
      guardianPhone: '+919800033300',
      guardianRelation: 'Mother'
    });

    const otherChild = await createStudent({
      instituteId: provisioned.institute.id,
      actorUserId: provisioned.owner.id,
      branchId,
      classBatchId: batchA._id.toString(),
      studentCode: 'KSPX-3002',
      fullName: 'Other Child',
      phone: '+919900033302',
      guardianName: 'Other Guardian',
      guardianPhone: '+919800044400'
    });

    const credRes = await request(app)
      .post(`/api/v1/students/${child1.id}/parent-credentials`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ sendVia: 'NONE' });
    const tempPass = credRes.body.data.temporaryCredentialNotice.temporaryPassword as string;

    const parentLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ identifier: 'KSPX-P-0001', password: tempPass });
    const pwdChanged = await request(app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${parentLogin.body.data.accessToken as string}`)
      .send({ currentPassword: tempPass, newPassword: 'ParentStrong!2026' });
    const parentToken = pwdChanged.body.data.accessToken as string;

    const todayDate = new Date();
    const todayKey = todayDate.toISOString().slice(0, 10);
    const monthKey = todayKey.slice(0, 7);
    const yesterday = new Date(Date.now() - 86400000);
    const yesterdayKey =
      yesterday.toISOString().slice(0, 7) === monthKey
        ? yesterday.toISOString().slice(0, 10)
        : `${monthKey}-01`;

    const [sessToday, sessOther] = await Promise.all([
      AttendanceSessionModel.create({
        instituteId: provisioned.institute.id,
        branchId,
        classBatchId: batchA._id,
        dateKey: todayKey,
        sessionDate: todayDate,
        markedByUserId: provisioned.owner.id,
        status: 'SUBMITTED'
      }),
      AttendanceSessionModel.create({
        instituteId: provisioned.institute.id,
        branchId,
        classBatchId: batchA._id,
        dateKey: yesterdayKey === todayKey ? `${monthKey}-02` : yesterdayKey,
        sessionDate: yesterday,
        markedByUserId: provisioned.owner.id,
        status: 'SUBMITTED'
      })
    ]);

    const secondDateKey = sessOther.dateKey;

    await AttendanceRecordModel.create([
      {
        instituteId: provisioned.institute.id,
        branchId,
        classBatchId: batchA._id,
        sessionId: sessToday._id,
        studentId: child1.id,
        dateKey: todayKey,
        sessionDate: todayDate,
        status: 'PRESENT',
        markedByUserId: provisioned.owner.id
      },
      {
        instituteId: provisioned.institute.id,
        branchId,
        classBatchId: batchA._id,
        sessionId: sessOther._id,
        studentId: child1.id,
        dateKey: secondDateKey,
        sessionDate: yesterday,
        status: 'ABSENT',
        remarks: 'Absent without notice',
        markedByUserId: provisioned.owner.id
      }
    ]);

    const pubExam = await AssessmentModel.create({
      instituteId: provisioned.institute.id,
      branchId,
      classBatchId: batchA._id,
      subjectId: physics._id,
      teacherId: teacher.teacher.id,
      title: 'Kinematics Midterm',
      examType: 'MIDTERM',
      examDate: todayDate,
      maxMarks: 100,
      status: 'PUBLISHED',
      createdByUserId: provisioned.owner.id
    });
    await AssessmentModel.create({
      instituteId: provisioned.institute.id,
      branchId,
      classBatchId: batchA._id,
      subjectId: physics._id,
      title: 'Hidden Draft Exam',
      examType: 'CLASS_TEST',
      examDate: todayDate,
      maxMarks: 50,
      status: 'DRAFT',
      createdByUserId: provisioned.owner.id
    });
    await StudentMarkModel.create({
      instituteId: provisioned.institute.id,
      branchId,
      assessmentId: pubExam._id,
      studentId: child1.id,
      obtainedMarks: 88,
      isAbsent: false,
      remarks: 'Great conceptual grip.'
    });

    await StudentFeedbackModel.create({
      instituteId: provisioned.institute.id,
      branchId,
      studentId: child1.id,
      classBatchId: batchA._id,
      subjectId: physics._id,
      teacherId: teacher.teacher.id,
      authorUserId: provisioned.owner.id,
      authorRole: 'TEACHER',
      periodLabel: 'December 2026',
      category: 'ACADEMIC',
      sentiment: 'POSITIVE',
      ratings: { discipline: 5, participation: 5, homework: 4 },
      title: 'Active Participation',
      comment: 'Consistent problem solving in Physics.',
      visibility: 'PARENT_ONLY',
      publishedAt: todayDate
    });

    const fee1 = await assignStudentFee({
      instituteId: provisioned.institute.id,
      actorUserId: provisioned.owner.id,
      studentId: child1.id,
      sourceType: 'CUSTOM',
      title: 'Annual Fee',
      totalAmountPaise: 1000000,
      paymentMode: 'FULL',
      dueDate: new Date(Date.now() - 86400000)
    });
    const pay1 = await recordPayment({
      instituteId: provisioned.institute.id,
      actorUserId: provisioned.owner.id,
      studentFeeId: fee1.id,
      amountPaise: 400000,
      method: 'UPI',
      referenceNumber: 'UTR-9988',
      idempotencyKey: 'p2-pay-1'
    });

    const otherFee = await assignStudentFee({
      instituteId: provisioned.institute.id,
      actorUserId: provisioned.owner.id,
      studentId: otherChild.id,
      sourceType: 'CUSTOM',
      title: 'Other Fee',
      totalAmountPaise: 500000,
      paymentMode: 'FULL',
      dueDate: new Date(Date.now() + 86400000)
    });
    const otherPay = await recordPayment({
      instituteId: provisioned.institute.id,
      actorUserId: provisioned.owner.id,
      studentFeeId: otherFee.id,
      amountPaise: 100000,
      method: 'CASH',
      idempotencyKey: 'p2-pay-other'
    });

    await request(app)
      .post('/api/v1/notifications/payment-reminders')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ studentFeeId: fee1.id, channels: ['SMS'], recipientTargets: ['GUARDIAN'] });

    const childrenRes = await request(app)
      .get('/api/v1/parent/children')
      .set('Authorization', `Bearer ${parentToken}`);
    expect(childrenRes.status).toBe(200);
    expect(childrenRes.body.data.children).toHaveLength(1);
    expect(childrenRes.body.data.children[0].id).toBe(child1.id);
    expect(childrenRes.body.data.unreadNotificationsCount).toBe(1);

    const profileRes = await request(app)
      .get('/api/v1/parent/profile')
      .set('Authorization', `Bearer ${parentToken}`);
    expect(profileRes.status).toBe(200);
    expect(profileRes.body.data.parent.loginId).toBe('KSPX-P-0001');

    const forbiddenHome = await request(app)
      .get(`/api/v1/parent/children/${otherChild.id}/home`)
      .set('Authorization', `Bearer ${parentToken}`);
    expect(forbiddenHome.status).toBe(403);

    const homeRes = await request(app)
      .get(`/api/v1/parent/children/${child1.id}/home`)
      .set('Authorization', `Bearer ${parentToken}`);
    expect(homeRes.status).toBe(200);
    expect(homeRes.body.data.todayAttendance.status).toBe('PRESENT');
    expect(homeRes.body.data.attendanceSummary.present).toBe(1);
    expect(homeRes.body.data.attendanceSummary.absent).toBe(1);
    expect(homeRes.body.data.marksSummary.averagePercent).toBe(88);
    expect(homeRes.body.data.recentReviews).toHaveLength(1);

    const calRes = await request(app)
      .get(`/api/v1/parent/children/${child1.id}/calendar?month=${monthKey}&date=${todayKey}`)
      .set('Authorization', `Bearer ${parentToken}`);
    expect(calRes.status).toBe(200);
    expect(calRes.body.data.summary.present).toBe(1);
    expect(calRes.body.data.summary.absent).toBe(1);
    expect(calRes.body.data.summary.attendancePct).toBe(50);
    expect(calRes.body.data.exams).toHaveLength(1);
    expect(calRes.body.data.selectedDateDetail.attendance.status).toBe('PRESENT');
    expect(calRes.body.data.selectedDateDetail.exams).toHaveLength(1);

    const absentOnlyRes = await request(app)
      .get(`/api/v1/parent/children/${child1.id}/calendar?month=${monthKey}&status=ABSENT`)
      .set('Authorization', `Bearer ${parentToken}`);
    expect(absentOnlyRes.status).toBe(200);
    expect(absentOnlyRes.body.data.attendanceRecords).toHaveLength(1);
    expect(absentOnlyRes.body.data.attendanceRecords[0].dateKey).toBe(secondDateKey);

    const [marksRes, reviewsRes, ttRes, notes404] = await Promise.all([
      request(app)
        .get(`/api/v1/parent/children/${child1.id}/academics/marks`)
        .set('Authorization', `Bearer ${parentToken}`),
      request(app)
        .get(`/api/v1/parent/children/${child1.id}/academics/reviews`)
        .set('Authorization', `Bearer ${parentToken}`),
      request(app)
        .get(`/api/v1/parent/children/${child1.id}/academics/timetable?dayOfWeek=MONDAY`)
        .set('Authorization', `Bearer ${parentToken}`),
      request(app)
        .get(`/api/v1/parent/children/${child1.id}/academics/materials`)
        .set('Authorization', `Bearer ${parentToken}`)
    ]);

    expect(marksRes.status).toBe(200);
    expect(marksRes.body.data.items).toHaveLength(1);
    expect(reviewsRes.status).toBe(200);
    expect(reviewsRes.body.data.items[0].title).toBe('Active Participation');
    expect(reviewsRes.body.data.items[0].authorName).toBe('Dr. Meera Kulkarni');
    expect(ttRes.status).toBe(200);
    expect(ttRes.body.data).toHaveLength(1);
    expect(notes404.status).toBe(404);

    const feesRes = await request(app)
      .get(`/api/v1/parent/children/${child1.id}/fees`)
      .set('Authorization', `Bearer ${parentToken}`);
    expect(feesRes.status).toBe(200);
    expect(feesRes.body.data.summary.outstandingPaise).toBe(600000);

    const receiptRes = await request(app)
      .get(`/api/v1/parent/children/${child1.id}/payments/${pay1.body.data.id}/receipt`)
      .set('Authorization', `Bearer ${parentToken}`);
    expect(receiptRes.status).toBe(200);
    expect(receiptRes.body.data.receiptNumber).toBe(pay1.body.data.receiptNumber);
    expect(receiptRes.body.data.amountPaise).toBe(400000);
    expect(receiptRes.body.data.student.studentCode).toBe('KSPX-3001');

    const crossReceipt = await request(app)
      .get(`/api/v1/parent/children/${child1.id}/payments/${otherPay.body.data.id}/receipt`)
      .set('Authorization', `Bearer ${parentToken}`);
    expect(crossReceipt.status).toBe(404);

    const notifRes = await request(app)
      .get('/api/v1/parent/notifications')
      .set('Authorization', `Bearer ${parentToken}`);
    expect(notifRes.status).toBe(200);
    expect(notifRes.body.data.unreadCount).toBe(1);
    expect(notifRes.body.data.items[0].upiLink).toContain('upi://pay?');

    const notifId = notifRes.body.data.items[0].id as string;
    const readRes = await request(app)
      .patch(`/api/v1/parent/notifications/${notifId}/read`)
      .set('Authorization', `Bearer ${parentToken}`);
    expect(readRes.status).toBe(200);
    expect(readRes.body.data.isRead).toBe(true);

    const readAllRes = await request(app)
      .post('/api/v1/parent/notifications/read-all')
      .set('Authorization', `Bearer ${parentToken}`);
    expect(readAllRes.status).toBe(200);
  });
});
