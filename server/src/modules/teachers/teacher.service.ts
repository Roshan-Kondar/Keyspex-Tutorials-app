import argon2 from 'argon2';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { runInTransaction } from '../../config/db.js';
import { assertInstituteBranch, assertValidObjectId } from '../../middleware/authorize.js';
import { AppError } from '../../middleware/errorHandler.js';
import { BranchModel } from '../../models/Branch.js';
import { ClassBatchModel } from '../../models/ClassBatch.js';
import type { AccountStatus } from '../../models/enums.js';
import { InstituteModel } from '../../models/Institute.js';
import { RefreshTokenModel } from '../../models/RefreshToken.js';
import { SubjectModel } from '../../models/Subject.js';
import { TeacherAssignmentModel } from '../../models/TeacherAssignment.js';
import { TeacherProfileModel } from '../../models/TeacherProfile.js';
import { UserModel } from '../../models/User.js';
import { encryptCredentialSecret } from '../../utils/credentialVault.js';
import { recordAuditLog } from '../audit/audit.service.js';

export interface CreateTeacherInput {
  instituteId: string;
  actorUserId: string;
  name: string;
  email: string;
  phone?: string;
  qualification?: string;
  branchIds: string[];
  temporaryPassword?: string;
}

export interface UpdateTeacherInput {
  instituteId: string;
  actorUserId: string;
  teacherId: string;
  name?: string;
  phone?: string;
  qualification?: string;
  branchIds?: string[];
  status?: AccountStatus;
}

export async function listTeachers(params: {
  instituteId: string;
  branchId?: string;
  status?: AccountStatus | 'ALL';
  search?: string;
}) {
  const filter: Record<string, unknown> = { instituteId: params.instituteId };
  if (params.branchId && params.branchId !== 'ALL') {
    await assertInstituteBranch(params.instituteId, params.branchId);
    filter.branchIds = new mongoose.Types.ObjectId(params.branchId);
  }
  if (params.status && params.status !== 'ALL') {
    filter.status = params.status;
  }

  const profiles = await TeacherProfileModel.find(filter)
    .sort({ createdAt: -1 })
    .populate<{
      userId: {
        _id: mongoose.Types.ObjectId;
        name: string;
        email: string;
        loginId?: string;
        phone?: string;
        status: AccountStatus;
      };
    }>('userId', 'name email loginId phone status')
    .populate<{ branchIds: Array<{ _id: mongoose.Types.ObjectId; name: string; code: string }> }>(
      'branchIds',
      'name code'
    )
    .lean();

  const teacherIds = profiles.map((p) => p._id);
  const assignments = await TeacherAssignmentModel.find({
    instituteId: params.instituteId,
    teacherId: { $in: teacherIds },
    status: 'ACTIVE'
  })
    .populate<{ branchId: { _id: mongoose.Types.ObjectId; name: string } }>('branchId', 'name')
    .populate<{ classBatchId: { _id: mongoose.Types.ObjectId; name: string } }>(
      'classBatchId',
      'name'
    )
    .populate<{ subjectId: { _id: mongoose.Types.ObjectId; name: string; code: string } }>(
      'subjectId',
      'name code'
    )
    .lean();

  const assignmentsByTeacher = new Map<string, typeof assignments>();
  for (const a of assignments) {
    const key = a.teacherId.toString();
    const list = assignmentsByTeacher.get(key) ?? [];
    list.push(a);
    assignmentsByTeacher.set(key, list);
  }

  const searchLower = params.search?.trim().toLowerCase();

  return profiles
    .filter((p) => {
      if (!searchLower) return true;
      const name = p.userId?.name?.toLowerCase() ?? '';
      const email = p.userId?.email?.toLowerCase() ?? '';
      const loginId = p.userId?.loginId?.toLowerCase() ?? '';
      const phone = p.userId?.phone?.toLowerCase() ?? '';
      return (
        name.includes(searchLower) ||
        email.includes(searchLower) ||
        loginId.includes(searchLower) ||
        phone.includes(searchLower)
      );
    })
    .map((p) => {
      const tid = p._id.toString();
      const teacherAssignments = assignmentsByTeacher.get(tid) ?? [];
      return {
        id: tid,
        userId: p.userId?._id ? p.userId._id.toString() : String(p.userId),
        name: p.userId?.name ?? 'Teacher',
        email: p.userId?.email ?? '',
        loginId: p.userId?.loginId,
        phone: p.userId?.phone,
        qualification: p.qualification,
        status: p.status,
        branchIds: (p.branchIds ?? []).map((b) => (b._id ? b._id.toString() : String(b))),
        branches: (p.branchIds ?? []).map((b) => ({
          id: b._id.toString(),
          name: b.name,
          code: b.code
        })),
        assignments: teacherAssignments.map((a) => ({
          id: a._id.toString(),
          teacherId: tid,
          branchId: a.branchId?._id ? a.branchId._id.toString() : String(a.branchId),
          branchName: a.branchId?.name,
          classBatchId: a.classBatchId?._id
            ? a.classBatchId._id.toString()
            : String(a.classBatchId),
          classBatchName: a.classBatchId?.name,
          subjectId: a.subjectId?._id ? a.subjectId._id.toString() : String(a.subjectId),
          subjectName: a.subjectId?.name,
          subjectCode: a.subjectId?.code,
          status: a.status
        })),
        createdAt: p.createdAt.toISOString()
      };
    });
}

async function generateNextTeacherLoginId(
  instituteId: string,
  session?: mongoose.ClientSession | null
): Promise<string> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const institute = await InstituteModel.findByIdAndUpdate(
      instituteId,
      { $inc: { 'settings.teacherCodeNextSeq': 1 } },
      { session: session ?? undefined, returnDocument: 'before' }
    ).lean();

    if (!institute) {
      throw new AppError(404, 'INSTITUTE_NOT_FOUND', 'Institute not found');
    }
    const prefix = institute.settings?.studentCodePrefix || 'KSPX';
    const seq = institute.settings?.teacherCodeNextSeq ?? 1;
    const candidate = `${prefix}-T-${String(seq).padStart(4, '0')}`;

    const exists = await UserModel.exists({ loginId: candidate }).session(session ?? null);
    if (!exists) {
      return candidate;
    }
  }

  throw new AppError(409, 'TEACHER_CODE_EXHAUSTED', 'Unable to allocate unique teacher login ID');
}

export async function createTeacher(input: CreateTeacherInput) {
  const normalizedEmail = input.email.trim().toLowerCase();
  const exists = await UserModel.exists({ email: normalizedEmail });
  if (exists) {
    throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
  }

  if (input.branchIds.length === 0) {
    throw new AppError(400, 'BRANCH_REQUIRED', 'Assign at least one active branch to the teacher');
  }

  for (const bId of input.branchIds) {
    await assertInstituteBranch(input.instituteId, bId, { requireActive: true });
  }

  const rawTempPassword =
    input.temporaryPassword?.trim() || `KSPX-${crypto.randomBytes(6).toString('base64url')}`;
  const passwordHash = await argon2.hash(rawTempPassword, { type: argon2.argon2id });
  const encryptedPassword = encryptCredentialSecret(rawTempPassword);

  return runInTransaction(async (session) => {
    const loginId = await generateNextTeacherLoginId(input.instituteId, session);
    const [user] = await UserModel.create(
      [
        {
          name: input.name.trim(),
          email: normalizedEmail,
          loginId,
          phone: input.phone?.trim(),
          passwordHash,
          encryptedPassword,
          role: 'TEACHER',
          instituteId: input.instituteId,
          status: 'ACTIVE',
          mustChangePassword: true
        }
      ],
      session ? { session } : undefined
    );

    if (!user) {
      throw new Error('Failed to create teacher user');
    }

    const [profile] = await TeacherProfileModel.create(
      [
        {
          instituteId: input.instituteId,
          userId: user._id,
          branchIds: input.branchIds,
          qualification: input.qualification?.trim(),
          status: 'ACTIVE'
        }
      ],
      session ? { session } : undefined
    );

    if (!profile) {
      throw new Error('Failed to create teacher profile');
    }

    await recordAuditLog({
      instituteId: input.instituteId,
      actorUserId: input.actorUserId,
      actorRole: 'OWNER',
      action: 'TEACHER_PROVISIONED',
      targetType: 'TeacherProfile',
      targetId: profile._id.toString(),
      metadata: { branchCount: input.branchIds.length },
      session
    });

    const branches = await BranchModel.find({
      _id: { $in: input.branchIds },
      instituteId: input.instituteId
    })
      .select('name code')
      .session(session)
      .lean();

    return {
      teacher: {
        id: profile._id.toString(),
        userId: user._id.toString(),
        name: user.name,
        email: user.email ?? normalizedEmail,
        loginId,
        phone: user.phone,
        qualification: profile.qualification,
        status: profile.status,
        branchIds: input.branchIds,
        branches: branches.map((b) => ({
          id: b._id.toString(),
          name: b.name,
          code: b.code
        })),
        assignments: [],
        createdAt: profile.createdAt.toISOString()
      },
      // Returned once at provisioning time; encrypted copy stored in vault for Owner User Management.
      temporaryCredentialNotice: {
        loginId,
        email: user.email ?? normalizedEmail,
        temporaryPassword: rawTempPassword,
        mustChangePassword: true,
        deliveryTodo:
          'Share Teacher Login ID and temporary password securely or view anytime in User Management.'
      }
    };
  });
}

export async function resetTeacherCredentials(params: {
  instituteId: string;
  actorUserId: string;
  teacherId: string;
  customPassword?: string;
}) {
  assertValidObjectId(params.teacherId, 'teacherId');
  const profile = await TeacherProfileModel.findOne({
    _id: params.teacherId,
    instituteId: params.instituteId
  });
  if (!profile) {
    throw new AppError(404, 'TEACHER_NOT_FOUND', 'Teacher not found in your institute');
  }

  const user = await UserModel.findOne({
    _id: profile.userId,
    instituteId: params.instituteId,
    role: 'TEACHER'
  });
  if (!user) {
    throw new AppError(404, 'TEACHER_USER_NOT_FOUND', 'Teacher account not found');
  }

  const customPwd = params.customPassword?.trim();
  const rawTempPassword = customPwd || `KSPX-${crypto.randomBytes(6).toString('base64url')}`;
  const mustChangePassword = !customPwd;
  const passwordHash = await argon2.hash(rawTempPassword, { type: argon2.argon2id });
  const encryptedPassword = encryptCredentialSecret(rawTempPassword);

  await runInTransaction(async (session) => {
    await UserModel.updateOne(
      { _id: user._id, instituteId: params.instituteId },
      {
        $set: {
          passwordHash,
          encryptedPassword,
          status: 'ACTIVE',
          mustChangePassword
        }
      },
      session ? { session } : undefined
    );

    if (profile.status !== 'ACTIVE') {
      profile.status = 'ACTIVE';
      await profile.save(session ? { session } : undefined);
    }

    await RefreshTokenModel.updateMany(
      { userId: user._id, revokedAt: { $exists: false } },
      { $set: { revokedAt: new Date() } },
      session ? { session } : undefined
    );

    await recordAuditLog({
      instituteId: params.instituteId,
      actorUserId: params.actorUserId,
      actorRole: 'OWNER',
      action: 'TEACHER_CREDENTIALS_RESET',
      targetType: 'TeacherProfile',
      targetId: profile._id.toString(),
      metadata: { userId: user._id.toString() },
      session
    });
  });

  return {
    teacherId: profile._id.toString(),
    userId: user._id.toString(),
    isReset: true,
    temporaryCredentialNotice: {
      loginId: user.loginId ?? user.email ?? '',
      email: user.email ?? '',
      temporaryPassword: rawTempPassword,
      mustChangePassword
    }
  };
}

export async function getTeacherDetail(instituteId: string, teacherId: string) {
  assertValidObjectId(teacherId, 'teacherId');
  const all = await listTeachers({ instituteId });
  const found = all.find((t) => t.id === teacherId);
  if (!found) {
    throw new AppError(404, 'TEACHER_NOT_FOUND', 'Teacher not found in your institute');
  }
  return found;
}

export async function updateTeacher(input: UpdateTeacherInput) {
  assertValidObjectId(input.teacherId, 'teacherId');
  const profile = await TeacherProfileModel.findOne({
    _id: input.teacherId,
    instituteId: input.instituteId
  });
  if (!profile) {
    throw new AppError(404, 'TEACHER_NOT_FOUND', 'Teacher not found in your institute');
  }

  if (input.branchIds) {
    if (input.branchIds.length === 0) {
      throw new AppError(400, 'BRANCH_REQUIRED', 'Teacher must belong to at least one branch');
    }
    for (const bId of input.branchIds) {
      await assertInstituteBranch(input.instituteId, bId, { requireActive: true });
    }
    profile.branchIds = input.branchIds.map((id) => new mongoose.Types.ObjectId(id));
  }

  if (input.qualification !== undefined) {
    profile.qualification = input.qualification.trim();
  }
  if (input.status !== undefined) {
    profile.status = input.status;
  }

  await runInTransaction(async (session) => {
    await profile.save({ session: session ?? undefined });

    const userUpdate: Record<string, unknown> = {};
    if (input.name !== undefined) userUpdate.name = input.name.trim();
    if (input.phone !== undefined) userUpdate.phone = input.phone.trim();
    if (input.status !== undefined) userUpdate.status = input.status;

    if (Object.keys(userUpdate).length > 0) {
      await UserModel.updateOne(
        { _id: profile.userId, instituteId: input.instituteId },
        { $set: userUpdate },
        session ? { session } : undefined
      );
    }

    await recordAuditLog({
      instituteId: input.instituteId,
      actorUserId: input.actorUserId,
      actorRole: 'OWNER',
      action: input.status === 'INACTIVE' ? 'TEACHER_DEACTIVATED' : 'TEACHER_UPDATED',
      targetType: 'TeacherProfile',
      targetId: profile._id.toString(),
      session
    });
  });

  return getTeacherDetail(input.instituteId, profile._id.toString());
}

export async function assignTeacherSubjects(params: {
  instituteId: string;
  actorUserId: string;
  teacherId: string;
  assignments: Array<{ branchId: string; classBatchId: string; subjectId: string }>;
}) {
  assertValidObjectId(params.teacherId, 'teacherId');
  const profile = await TeacherProfileModel.findOne({
    _id: params.teacherId,
    instituteId: params.instituteId
  });
  if (!profile) {
    throw new AppError(404, 'TEACHER_NOT_FOUND', 'Teacher not found in your institute');
  }
  if (profile.status !== 'ACTIVE') {
    throw new AppError(409, 'TEACHER_INACTIVE', 'Cannot assign classes to an inactive teacher');
  }

  for (const item of params.assignments) {
    await assertInstituteBranch(params.instituteId, item.branchId, { requireActive: true });
    assertValidObjectId(item.classBatchId, 'classBatchId');
    assertValidObjectId(item.subjectId, 'subjectId');

    const [batch, subject] = await Promise.all([
      ClassBatchModel.findOne({
        _id: item.classBatchId,
        instituteId: params.instituteId,
        branchId: item.branchId,
        status: 'ACTIVE'
      }).lean(),
      SubjectModel.findOne({
        _id: item.subjectId,
        instituteId: params.instituteId,
        status: 'ACTIVE'
      }).lean()
    ]);

    if (!batch) {
      throw new AppError(
        404,
        'CLASS_BATCH_NOT_FOUND',
        'Active Class/Batch not found in selected branch'
      );
    }
    if (!subject) {
      throw new AppError(404, 'SUBJECT_NOT_FOUND', 'Active Subject not found in your institute');
    }
  }

  await runInTransaction(async (session) => {
    const branchIdSet = new Set(profile.branchIds.map((id) => id.toString()));

    for (const item of params.assignments) {
      branchIdSet.add(item.branchId);
      await TeacherAssignmentModel.findOneAndUpdate(
        {
          instituteId: params.instituteId,
          teacherId: profile._id,
          branchId: item.branchId,
          classBatchId: item.classBatchId,
          subjectId: item.subjectId
        },
        { $set: { status: 'ACTIVE' } },
        { upsert: true, returnDocument: 'after', session: session ?? undefined }
      );
    }

    profile.branchIds = Array.from(branchIdSet).map((id) => new mongoose.Types.ObjectId(id));
    await profile.save({ session: session ?? undefined });

    await recordAuditLog({
      instituteId: params.instituteId,
      actorUserId: params.actorUserId,
      actorRole: 'OWNER',
      action: 'TEACHER_ASSIGNMENTS_UPDATED',
      targetType: 'TeacherProfile',
      targetId: profile._id.toString(),
      metadata: { assignmentCount: params.assignments.length },
      session
    });
  });

  return getTeacherDetail(params.instituteId, profile._id.toString());
}

export async function removeTeacherAssignment(params: {
  instituteId: string;
  actorUserId: string;
  teacherId: string;
  assignmentId: string;
}) {
  assertValidObjectId(params.teacherId, 'teacherId');
  assertValidObjectId(params.assignmentId, 'assignmentId');

  const updated = await TeacherAssignmentModel.findOneAndUpdate(
    {
      _id: params.assignmentId,
      teacherId: params.teacherId,
      instituteId: params.instituteId
    },
    { $set: { status: 'INACTIVE' } },
    { returnDocument: 'after' }
  ).lean();

  if (!updated) {
    throw new AppError(404, 'ASSIGNMENT_NOT_FOUND', 'Teacher assignment not found');
  }

  await recordAuditLog({
    instituteId: params.instituteId,
    branchId: updated.branchId.toString(),
    actorUserId: params.actorUserId,
    actorRole: 'OWNER',
    action: 'TEACHER_ASSIGNMENT_REMOVED',
    targetType: 'TeacherAssignment',
    targetId: updated._id.toString()
  });

  return getTeacherDetail(params.instituteId, params.teacherId);
}
