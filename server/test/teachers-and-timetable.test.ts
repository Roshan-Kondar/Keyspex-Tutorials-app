import argon2 from 'argon2';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { UserModel } from '../src/models/User.js';
import { provisionOwnerAccount } from '../src/modules/auth/auth.service.js';
import { clearTestDatabase, setupTestDatabase, teardownTestDatabase } from './setup.js';

async function setupOwnerWithTwoBranches() {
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
    ownerName: 'Owner',
    ownerEmail: 'owner@keyspex.test',
    password: 'OwnerPass!2026',
    instituteName: 'Keyspex Tutorials',
    initialBranch: { name: 'Main Branch', code: 'MAIN', address: 'Pune' }
  });

  const loginRes = await request(app)
    .post('/api/v1/auth/login')
    .send({ email: 'owner@keyspex.test', password: 'OwnerPass!2026' });
  const token = loginRes.body.data.accessToken as string;

  const b2Res = await request(app)
    .post('/api/v1/branches')
    .set('Authorization', `Bearer ${token}`)
    .send({ name: 'West Branch', code: 'WEST', address: 'Baner' });

  return {
    app,
    token,
    branch1Id: owner.initialBranch!.id,
    branch2Id: b2Res.body.data.id as string
  };
}

describe('Phase 4 — Teachers, Subjects, Classes & Timetable Conflicts', () => {
  beforeAll(async () => {
    await setupTestDatabase();
  });

  beforeEach(async () => {
    await clearTestDatabase();
  });

  afterAll(async () => {
    await teardownTestDatabase();
  });

  it('provisions teacher with multi-subject/multi-branch assignments and blocks deactivated teacher login', async () => {
    const { app, token, branch1Id, branch2Id } = await setupOwnerWithTwoBranches();

    const subMath = await request(app)
      .post('/api/v1/subjects')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Mathematics', code: 'MATH10' });
    const subPhys = await request(app)
      .post('/api/v1/subjects')
      .set('Authorization', `Bearer ${token}`)
      .send({ name: 'Physics', code: 'PHYS10' });
    expect(subMath.status).toBe(201);
    expect(subPhys.status).toBe(201);

    const batch1 = await request(app)
      .post('/api/v1/classes')
      .set('Authorization', `Bearer ${token}`)
      .send({ branchId: branch1Id, name: 'Class 10 Morning', code: '10M' });
    const batch2 = await request(app)
      .post('/api/v1/classes')
      .set('Authorization', `Bearer ${token}`)
      .send({ branchId: branch2Id, name: 'Class 10 Evening', code: '10E' });

    const teacherRes = await request(app)
      .post('/api/v1/teachers')
      .set('Authorization', `Bearer ${token}`)
      .send({
        name: 'Prof. Vikram Kulkarni',
        email: 'vikram@keyspex.test',
        phone: '+919822001122',
        qualification: 'M.Sc. Physics & Math',
        branchIds: [branch1Id, branch2Id]
      });

    expect(teacherRes.status).toBe(201);
    const teacherId = teacherRes.body.data.teacher.id as string;
    const tempPassword = teacherRes.body.data.temporaryCredentialNotice.temporaryPassword as string;
    expect(tempPassword).toBeTruthy();

    // Assign multiple subjects across branches and batches
    const assignRes = await request(app)
      .post(`/api/v1/teachers/${teacherId}/assignments`)
      .set('Authorization', `Bearer ${token}`)
      .send({
        assignments: [
          {
            branchId: branch1Id,
            classBatchId: batch1.body.data.id,
            subjectId: subMath.body.data.id
          },
          {
            branchId: branch2Id,
            classBatchId: batch2.body.data.id,
            subjectId: subPhys.body.data.id
          }
        ]
      });

    expect(assignRes.status).toBe(201);
    expect(assignRes.body.data.assignments).toHaveLength(2);

    // GET /teachers never exposes passwords
    const listRes = await request(app)
      .get('/api/v1/teachers')
      .set('Authorization', `Bearer ${token}`);
    expect(listRes.status).toBe(200);
    expect(JSON.stringify(listRes.body)).not.toContain(tempPassword);

    // Teacher can log in while active, and is blocked once deactivated
    const teacherLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'vikram@keyspex.test', password: tempPassword });
    expect(teacherLogin.status).toBe(200);
    expect(teacherLogin.body.data.user.role).toBe('TEACHER');

    await request(app)
      .patch(`/api/v1/teachers/${teacherId}`)
      .set('Authorization', `Bearer ${token}`)
      .send({ status: 'INACTIVE' });

    const deactivatedLogin = await request(app)
      .post('/api/v1/auth/login')
      .send({ email: 'vikram@keyspex.test', password: tempPassword });
    expect(deactivatedLogin.status).toBe(403);
  });

  it('detects teacher, class/batch, and room timetable overlaps while allowing adjacent slots and period revisions', async () => {
    const { app, token, branch1Id, branch2Id } = await setupOwnerWithTwoBranches();

    const sMath = (
      await request(app)
        .post('/api/v1/subjects')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Mathematics', code: 'MATH' })
    ).body.data.id as string;

    const sChem = (
      await request(app)
        .post('/api/v1/subjects')
        .set('Authorization', `Bearer ${token}`)
        .send({ name: 'Chemistry', code: 'CHEM' })
    ).body.data.id as string;

    const b1 = (
      await request(app)
        .post('/api/v1/classes')
        .set('Authorization', `Bearer ${token}`)
        .send({ branchId: branch1Id, name: 'Batch A', code: 'BA' })
    ).body.data.id as string;

    const b1Other = (
      await request(app)
        .post('/api/v1/classes')
        .set('Authorization', `Bearer ${token}`)
        .send({ branchId: branch1Id, name: 'Batch B', code: 'BB' })
    ).body.data.id as string;

    const b2 = (
      await request(app)
        .post('/api/v1/classes')
        .set('Authorization', `Bearer ${token}`)
        .send({ branchId: branch2Id, name: 'West Batch', code: 'WB' })
    ).body.data.id as string;

    const t1 = (
      await request(app)
        .post('/api/v1/teachers')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'Teacher One',
          email: 't1@keyspex.test',
          branchIds: [branch1Id, branch2Id]
        })
    ).body.data.teacher.id as string;

    const t2 = (
      await request(app)
        .post('/api/v1/teachers')
        .set('Authorization', `Bearer ${token}`)
        .send({
          name: 'Teacher Two',
          email: 't2@keyspex.test',
          branchIds: [branch1Id]
        })
    ).body.data.teacher.id as string;

    // 1. Create base slot: Monday 09:00-10:00, Room 101
    const baseRes = await request(app)
      .post('/api/v1/timetable')
      .set('Authorization', `Bearer ${token}`)
      .send({
        branchId: branch1Id,
        classBatchId: b1,
        subjectId: sMath,
        teacherId: t1,
        dayOfWeek: 'MONDAY',
        startTime: '09:00',
        endTime: '10:00',
        room: 'R101',
        periodLabel: 'Term-1'
      });
    expect(baseRes.status).toBe(201);

    // 2. Teacher overlap across a DIFFERENT branch at 09:30-10:30 -> 409 TEACHER_CONFLICT
    const teacherConflict = await request(app)
      .post('/api/v1/timetable')
      .set('Authorization', `Bearer ${token}`)
      .send({
        branchId: branch2Id,
        classBatchId: b2,
        subjectId: sChem,
        teacherId: t1,
        dayOfWeek: 'MONDAY',
        startTime: '09:30',
        endTime: '10:30',
        room: 'R202',
        periodLabel: 'Term-1'
      });
    expect(teacherConflict.status).toBe(409);
    expect(teacherConflict.body.error.code).toBe('TIMETABLE_CONFLICT');
    expect(teacherConflict.body.error.details.conflicts[0].type).toBe('TEACHER_CONFLICT');

    // 3. Class/batch overlap with different teacher & room -> 409 CLASS_BATCH_CONFLICT
    const batchConflict = await request(app)
      .post('/api/v1/timetable')
      .set('Authorization', `Bearer ${token}`)
      .send({
        branchId: branch1Id,
        classBatchId: b1,
        subjectId: sChem,
        teacherId: t2,
        dayOfWeek: 'MONDAY',
        startTime: '09:15',
        endTime: '09:45',
        room: 'R102',
        periodLabel: 'Term-1'
      });
    expect(batchConflict.status).toBe(409);
    expect(batchConflict.body.error.details.conflicts[0].type).toBe('CLASS_BATCH_CONFLICT');

    // 4. Room overlap with different teacher & batch -> 409 ROOM_CONFLICT
    const roomConflict = await request(app)
      .post('/api/v1/timetable')
      .set('Authorization', `Bearer ${token}`)
      .send({
        branchId: branch1Id,
        classBatchId: b1Other,
        subjectId: sChem,
        teacherId: t2,
        dayOfWeek: 'MONDAY',
        startTime: '09:00',
        endTime: '10:00',
        room: 'r101',
        periodLabel: 'Term-1'
      });
    expect(roomConflict.status).toBe(409);
    expect(roomConflict.body.error.details.conflicts[0].type).toBe('ROOM_CONFLICT');

    // 5. Adjacent slot 10:00-11:00 succeeds cleanly
    const adjacentRes = await request(app)
      .post('/api/v1/timetable')
      .set('Authorization', `Bearer ${token}`)
      .send({
        branchId: branch1Id,
        classBatchId: b1,
        subjectId: sChem,
        teacherId: t1,
        dayOfWeek: 'MONDAY',
        startTime: '10:00',
        endTime: '11:00',
        room: 'R101',
        periodLabel: 'Term-1'
      });
    expect(adjacentRes.status).toBe(201);

    // 6. Period revision with multiple entries preserves prior entries as REVISED
    const reviseRes = await request(app)
      .post('/api/v1/timetable/revise-period')
      .set('Authorization', `Bearer ${token}`)
      .send({
        branchId: branch1Id,
        periodLabel: 'Term-1',
        entries: [
          {
            classBatchId: b1,
            subjectId: sMath,
            teacherId: t1,
            dayOfWeek: 'TUESDAY',
            startTime: '09:00',
            endTime: '10:00',
            room: 'R101'
          },
          {
            classBatchId: b1,
            subjectId: sChem,
            teacherId: t2,
            dayOfWeek: 'TUESDAY',
            startTime: '10:00',
            endTime: '11:00',
            room: 'R101'
          }
        ]
      });
    expect(reviseRes.status).toBe(200);
    expect(reviseRes.body.data.revisedCount).toBe(2);
    expect(reviseRes.body.data.createdCount).toBe(2);

    const historical = await request(app)
      .get('/api/v1/timetable?status=REVISED')
      .set('Authorization', `Bearer ${token}`);
    expect(historical.body.data).toHaveLength(2);
  });
});
