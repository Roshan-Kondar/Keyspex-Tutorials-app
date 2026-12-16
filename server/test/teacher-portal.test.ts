import argon2 from 'argon2';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { ParentNotificationModel } from '../src/models/ParentNotification.js';
import { StudentNotificationModel } from '../src/models/StudentNotification.js';
import { UserModel } from '../src/models/User.js';
import { provisionOwnerAccount } from '../src/modules/auth/auth.service.js';
import { clearTestDatabase, setupTestDatabase, teardownTestDatabase } from './setup.js';

async function setupTeacherScenario() {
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

  const [subMath, subChem, batchA, batchB] = await Promise.all([
    request(app)
      .post('/api/v1/subjects')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Mathematics', code: 'MATH10' }),
    request(app)
      .post('/api/v1/subjects')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ name: 'Chemistry', code: 'CHEM10' }),
    request(app)
      .post('/api/v1/classes')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ branchId, name: 'Batch 10A', code: '10A' }),
    request(app)
      .post('/api/v1/classes')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ branchId, name: 'Batch 10B', code: '10B' })
  ]);

  const [s1Res, s2Res, otherBatchStudentRes] = await Promise.all([
    request(app)
      .post('/api/v1/students')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        branchId,
        classBatchId: batchA.body.data.id,
        fullName: 'Aarav Kulkarni',
        phone: '+919800001001',
        guardianName: 'Rajesh Kulkarni',
        guardianPhone: '+919800002001'
      }),
    request(app)
      .post('/api/v1/students')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        branchId,
        classBatchId: batchA.body.data.id,
        fullName: 'Diya Deshmukh',
        phone: '+919800001002',
        guardianName: 'Sunita Deshmukh',
        guardianPhone: '+919800002002'
      }),
    request(app)
      .post('/api/v1/students')
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({
        branchId,
        classBatchId: batchB.body.data.id,
        fullName: 'Unassigned Student',
        phone: '+919800001003',
        guardianName: 'Other Parent',
        guardianPhone: '+919800002003'
      })
  ]);

  const [s1Creds, p1Creds] = await Promise.all([
    request(app)
      .post(`/api/v1/students/${s1Res.body.data.id}/credentials`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({}),
    request(app)
      .post(`/api/v1/students/${s1Res.body.data.id}/parent-credentials`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({})
  ]);

  const teacherCreate = await request(app)
    .post('/api/v1/teachers')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({
      name: 'Prof. Vikram Rao',
      email: 'vikram@keyspex.test',
      phone: '+919822001122',
      qualification: 'M.Sc Mathematics',
      branchIds: [branchId]
    });

  const teacherId = teacherCreate.body.data.teacher.id as string;
  const teacherLoginId = teacherCreate.body.data.temporaryCredentialNotice.loginId as string;
  const teacherTempPwd = teacherCreate.body.data.temporaryCredentialNotice
    .temporaryPassword as string;

  await request(app)
    .post(`/api/v1/teachers/${teacherId}/assignments`)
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

  const todayDay = [
    'SUNDAY',
    'MONDAY',
    'TUESDAY',
    'WEDNESDAY',
    'THURSDAY',
    'FRIDAY',
    'SATURDAY'
  ][new Date().getDay()];

  const timetableRes = await request(app)
    .post('/api/v1/timetable')
    .set('Authorization', `Bearer ${ownerToken}`)
    .send({
      branchId,
      classBatchId: batchA.body.data.id,
      subjectId: subMath.body.data.id,
      teacherId,
      dayOfWeek: todayDay,
      startTime: '09:00',
      endTime: '10:00',
      room: 'R-201',
      periodLabel: 'Morning Math'
    });

  return {
    app,
    ownerToken,
    branchId,
    mathId: subMath.body.data.id as string,
    chemId: subChem.body.data.id as string,
    batchAId: batchA.body.data.id as string,
    batchBId: batchB.body.data.id as string,
    student1Id: s1Res.body.data.id as string,
    student2Id: s2Res.body.data.id as string,
    otherStudentId: otherBatchStudentRes.body.data.id as string,
    student1Token: (
      await request(app).post('/api/v1/auth/login').send({
        identifier: s1Creds.body.data.temporaryCredentialNotice.loginId,
        password: s1Creds.body.data.temporaryCredentialNotice.temporaryPassword
      })
    ).body.data.accessToken as string,
    parent1UserId: p1Creds.body.data.parentUserId as string,
    teacherId,
    teacherLoginId,
    teacherTempPwd,
    timetableSlotId: timetableRes.body.data.id as string
  };
}

describe('Teacher Portal (/api/v1/teacher/*) — Auth, Lectures, Progress, Marks & 10MB Materials', () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('provisions Teacher Login ID (KSPX-T-0001), enforces password change, tracks lectures & timetable, and enforces assignment isolation', async () => {
    const ctx = await setupTeacherScenario();

    expect(ctx.teacherLoginId).toBe('KSPX-T-0001');

    // Login using Teacher ID (not email)
    const loginRes = await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ identifier: ctx.teacherLoginId, password: ctx.teacherTempPwd });
    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.role).toBe('TEACHER');
    expect(loginRes.body.data.user.mustChangePassword).toBe(true);

    const tempToken = loginRes.body.data.accessToken as string;

    // Change temporary password
    const changeRes = await request(ctx.app)
      .post('/api/v1/auth/change-password')
      .set('Authorization', `Bearer ${tempToken}`)
      .send({ currentPassword: ctx.teacherTempPwd, newPassword: 'TeacherNew!2026' });
    expect(changeRes.status).toBe(200);
    const teacherToken = changeRes.body.data.accessToken as string;

    // Owner User Management vault reflects the Teacher Login ID and updated password
    const vaultRes = await request(ctx.app)
      .get('/api/v1/owner/users')
      .set('Authorization', `Bearer ${ctx.ownerToken}`)
      .query({ role: 'TEACHER', search: 'KSPX-T-0001' });
    expect(vaultRes.status).toBe(200);
    expect(vaultRes.body.data.items[0].loginId).toBe('KSPX-T-0001');
    expect(vaultRes.body.data.items[0].password).toBe('TeacherNew!2026');

    // Non-teacher cannot access /api/v1/teacher/*
    const studentDenied = await request(ctx.app)
      .get('/api/v1/teacher/home')
      .set('Authorization', `Bearer ${ctx.student1Token}`);
    expect(studentDenied.status).toBe(403);

    // Home & Timetable show today's scheduled slot
    const homeRes = await request(ctx.app)
      .get('/api/v1/teacher/home')
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(homeRes.status).toBe(200);
    expect(homeRes.body.data.todaySchedule).toHaveLength(1);
    expect(homeRes.body.data.todaySchedule[0].isLoggedToday).toBe(false);

    const todayKey = new Date().toISOString().slice(0, 10);

    // Log scheduled lecture
    const logRes = await request(ctx.app)
      .post('/api/v1/teacher/lectures')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        classBatchId: ctx.batchAId,
        subjectId: ctx.mathId,
        timetableEntryId: ctx.timetableSlotId,
        dateKey: todayKey,
        topicCovered: 'Linear Equations in Two Variables'
      });
    expect(logRes.status).toBe(201);

    // Prevent duplicate log for the same scheduled slot on the same date
    const dupLogRes = await request(ctx.app)
      .post('/api/v1/teacher/lectures')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        classBatchId: ctx.batchAId,
        subjectId: ctx.mathId,
        timetableEntryId: ctx.timetableSlotId,
        dateKey: todayKey,
        topicCovered: 'Duplicate Attempt'
      });
    expect(dupLogRes.status).toBe(409);

    // Log one extra lecture
    const extraLogRes = await request(ctx.app)
      .post('/api/v1/teacher/lectures')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        classBatchId: ctx.batchAId,
        subjectId: ctx.mathId,
        dateKey: todayKey,
        durationMinutes: 45,
        topicCovered: 'Extra Doubt Clearing Session'
      });
    expect(extraLogRes.status).toBe(201);

    // Lectures counter & breakdown
    const lecturesList = await request(ctx.app)
      .get('/api/v1/teacher/lectures')
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(lecturesList.status).toBe(200);
    expect(lecturesList.body.data.summary.totalConducted).toBe(2);
    expect(lecturesList.body.data.summary.totalMinutes).toBe(105);
    expect(lecturesList.body.data.summary.byBatchSubject[0].count).toBe(2);

    // Unassigned batch/subject is rejected with 403
    const forbiddenProgress = await request(ctx.app)
      .get('/api/v1/teacher/progress')
      .set('Authorization', `Bearer ${teacherToken}`)
      .query({ classBatchId: ctx.batchBId, subjectId: ctx.mathId });
    expect(forbiddenProgress.status).toBe(403);

    const forbiddenSubject = await request(ctx.app)
      .get('/api/v1/teacher/progress')
      .set('Authorization', `Bearer ${teacherToken}`)
      .query({ classBatchId: ctx.batchAId, subjectId: ctx.chemId });
    expect(forbiddenSubject.status).toBe(403);

    const forbiddenStudent = await request(ctx.app)
      .get(`/api/v1/teacher/students/${ctx.otherStudentId}/progress`)
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(forbiddenStudent.status).toBe(403);
  });

  it('creates class tests, validates & saves bulk marks, syncs Student + Parent notifications, and tracks student progress', async () => {
    const ctx = await setupTeacherScenario();

    const loginRes = await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ identifier: ctx.teacherLoginId, password: ctx.teacherTempPwd });
    const teacherToken = loginRes.body.data.accessToken as string;

    const createTestRes = await request(ctx.app)
      .post('/api/v1/teacher/assessments')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        classBatchId: ctx.batchAId,
        subjectId: ctx.mathId,
        title: 'Chapter 1 Class Test',
        examType: 'CLASS_TEST',
        examDate: new Date().toISOString(),
        maxMarks: 50,
        passingMarks: 20,
        status: 'DRAFT'
      });
    expect(createTestRes.status).toBe(201);
    const assessmentId = createTestRes.body.data.id as string;

    // Invalid marks (> maxMarks) rejected
    const invalidMarksRes = await request(ctx.app)
      .put(`/api/v1/teacher/assessments/${assessmentId}/marks`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        status: 'PUBLISHED',
        entries: [{ studentId: ctx.student1Id, obtainedMarks: 75, isAbsent: false }]
      });
    expect(invalidMarksRes.status).toBe(400);

    // Save & publish marks for both students
    const saveMarksRes = await request(ctx.app)
      .put(`/api/v1/teacher/assessments/${assessmentId}/marks`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        status: 'PUBLISHED',
        entries: [
          {
            studentId: ctx.student1Id,
            obtainedMarks: 44,
            isAbsent: false,
            remarks: 'Excellent accuracy'
          },
          {
            studentId: ctx.student2Id,
            obtainedMarks: null,
            isAbsent: true,
            remarks: 'Medical leave'
          }
        ]
      });
    expect(saveMarksRes.status).toBe(200);
    expect(saveMarksRes.body.data.assessment.status).toBe('PUBLISHED');

    // Notifications created for Student and linked Parent
    const [studentNotifs, parentNotifs] = await Promise.all([
      StudentNotificationModel.find({ studentId: ctx.student1Id, type: 'MARKS_PUBLISHED' }).lean(),
      ParentNotificationModel.find({
        parentUserId: ctx.parent1UserId,
        type: 'MARKS_PUBLISHED'
      }).lean()
    ]);
    expect(studentNotifs).toHaveLength(1);
    expect(parentNotifs).toHaveLength(1);

    // Progress endpoint reflects the published marks
    const progressRes = await request(ctx.app)
      .get('/api/v1/teacher/progress')
      .set('Authorization', `Bearer ${teacherToken}`)
      .query({ classBatchId: ctx.batchAId, subjectId: ctx.mathId });
    expect(progressRes.status).toBe(200);
    expect(progressRes.body.data.summary.classAveragePercent).toBe(88);
    const aaravRow = progressRes.body.data.students.find(
      (s: { studentId: string }) => s.studentId === ctx.student1Id
    );
    expect(aaravRow.latestScore).toBe('44/50');
    expect(aaravRow.averagePercent).toBe(88);

    // Individual student detail + teacher feedback
    const fbRes = await request(ctx.app)
      .post(`/api/v1/teacher/students/${ctx.student1Id}/feedback`)
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        subjectId: ctx.mathId,
        category: 'ACADEMIC',
        sentiment: 'POSITIVE',
        title: 'Consistent Problem Solver',
        comment: 'Solved all bonus geometry problems cleanly.',
        visibility: 'PARENT_AND_STUDENT'
      });
    expect(fbRes.status).toBe(201);

    const studentDetail = await request(ctx.app)
      .get(`/api/v1/teacher/students/${ctx.student1Id}/progress`)
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(studentDetail.status).toBe(200);
    expect(studentDetail.body.data.exams).toHaveLength(1);
    expect(studentDetail.body.data.feedback).toHaveLength(1);
  });

  it('uploads notes, links, and compressed images/PDFs within 10MB limit, rejects oversized/spoofed files, and notifies students only', async () => {
    const ctx = await setupTeacherScenario();

    const loginRes = await request(ctx.app)
      .post('/api/v1/auth/login')
      .send({ identifier: ctx.teacherLoginId, password: ctx.teacherTempPwd });
    const teacherToken = loginRes.body.data.accessToken as string;

    // 1. Valid compressed JPEG upload
    const jpegBuffer = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(1024)]);
    const imgRes = await request(ctx.app)
      .post('/api/v1/teacher/materials')
      .set('Authorization', `Bearer ${teacherToken}`)
      .field('classBatchId', ctx.batchAId)
      .field('subjectId', ctx.mathId)
      .field('materialType', 'IMAGE')
      .field('title', 'Board Diagram — Trigonometry')
      .attach('file', jpegBuffer, { filename: 'diagram.jpg', contentType: 'image/jpeg' });
    expect(imgRes.status).toBe(201);
    expect(imgRes.body.data.downloadable).toBe(true);
    expect(imgRes.body.data.mimeType).toBe('image/jpeg');

    // Download the uploaded image
    const downloadRes = await request(ctx.app)
      .get(`/api/v1/teacher/materials/${imgRes.body.data.id}/download`)
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(downloadRes.status).toBe(200);
    expect(downloadRes.headers['content-type']).toBe('image/jpeg');

    // 2. Link & Note uploads
    const linkRes = await request(ctx.app)
      .post('/api/v1/teacher/materials')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        classBatchId: ctx.batchAId,
        subjectId: ctx.mathId,
        materialType: 'LINK',
        title: 'Khan Academy Practice',
        externalUrl: 'https://www.khanacademy.org/math'
      });
    expect(linkRes.status).toBe(201);

    const noteRes = await request(ctx.app)
      .post('/api/v1/teacher/materials')
      .set('Authorization', `Bearer ${teacherToken}`)
      .send({
        classBatchId: ctx.batchAId,
        subjectId: ctx.mathId,
        materialType: 'NOTE',
        title: 'Formula Revision Sheet',
        contentText: 'sin^2(x) + cos^2(x) = 1'
      });
    expect(noteRes.status).toBe(201);

    // 3. Reject > 10 MB file
    const oversizedBuffer = Buffer.concat([
      Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
      Buffer.alloc(10 * 1024 * 1024 + 64)
    ]);
    const overRes = await request(ctx.app)
      .post('/api/v1/teacher/materials')
      .set('Authorization', `Bearer ${teacherToken}`)
      .field('classBatchId', ctx.batchAId)
      .field('subjectId', ctx.mathId)
      .field('materialType', 'IMAGE')
      .field('title', 'Too Large Photo')
      .attach('file', oversizedBuffer, { filename: 'huge.jpg', contentType: 'image/jpeg' });
    expect(overRes.status).toBe(413);

    // 4. Reject spoofed non-PDF claiming to be PDF
    const fakePdf = Buffer.from('not-a-real-pdf-payload');
    const spoofRes = await request(ctx.app)
      .post('/api/v1/teacher/materials')
      .set('Authorization', `Bearer ${teacherToken}`)
      .field('classBatchId', ctx.batchAId)
      .field('subjectId', ctx.mathId)
      .field('materialType', 'PDF')
      .field('title', 'Spoofed PDF')
      .attach('file', fakePdf, { filename: 'fake.pdf', contentType: 'application/pdf' });
    expect(spoofRes.status).toBe(400);

    // Verify StudentNotification received NOTE_ADDED (3 items) and ParentNotification received ZERO
    const [studentNoteNotifs, parentNotifs] = await Promise.all([
      StudentNotificationModel.find({ studentId: ctx.student1Id, type: 'NOTE_ADDED' }).lean(),
      ParentNotificationModel.find({ parentUserId: ctx.parent1UserId }).lean()
    ]);
    expect(studentNoteNotifs).toHaveLength(3);
    expect(parentNotifs).toHaveLength(0);

    // Archive one material
    const delRes = await request(ctx.app)
      .delete(`/api/v1/teacher/materials/${noteRes.body.data.id}`)
      .set('Authorization', `Bearer ${teacherToken}`);
    expect(delRes.status).toBe(200);
  });
});
