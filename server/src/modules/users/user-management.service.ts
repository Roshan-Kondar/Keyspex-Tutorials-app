import { runInTransaction } from '../../config/db.js';
import { assertInstituteBranch, assertValidObjectId } from '../../middleware/authorize.js';
import { AppError } from '../../middleware/errorHandler.js';
import { BranchModel } from '../../models/Branch.js';
import { ClassBatchModel } from '../../models/ClassBatch.js';
import type { AccountStatus, EnrollmentStatus } from '../../models/enums.js';
import { GuardianLinkModel } from '../../models/GuardianLink.js';
import { RefreshTokenModel } from '../../models/RefreshToken.js';
import { StudentModel } from '../../models/Student.js';
import { TeacherAssignmentModel } from '../../models/TeacherAssignment.js';
import { TeacherProfileModel } from '../../models/TeacherProfile.js';
import { UserModel } from '../../models/User.js';
import { decryptCredentialSecret } from '../../utils/credentialVault.js';
import { buildSafeCsv } from '../../utils/csvSafe.js';
import { buildPagination, toPaginatedResult } from '../../utils/pagination.js';
import { normalizePhone } from '../../utils/phone.js';
import { recordAuditLog } from '../audit/audit.service.js';
import { issueParentCredentials, issueStudentCredentials } from '../students/student.service.js';
import { resetTeacherCredentials } from '../teachers/teacher.service.js';

export type ManagedUserRole = 'STUDENT' | 'TEACHER' | 'PARENT';
export type ManagedCredentialStatus = 'ACTIVE' | 'TEMP_PASSWORD' | 'NOT_SET' | 'INACTIVE';
export type ManagedUserSortOrder = 'asc' | 'desc';

export interface ManagedUserItem {
  id: string;
  role: ManagedUserRole;
  userId: string | null;
  studentId?: string;
  teacherId?: string;
  name: string;
  loginId: string | null;
  email?: string;
  phone?: string;
  password: string | null;
  hasStoredPassword: boolean;
  passwordResetRequired: boolean;
  accountStatus: AccountStatus | null;
  enrollmentStatus?: EnrollmentStatus;
  credentialStatus: ManagedCredentialStatus;
  mustChangePassword: boolean;
  canProvision: boolean;
  lastLoginAt: string | null;
  branches: { id: string; name: string; code: string }[];
  classBatches: { id: string; name: string }[];
  linkedStudents?: {
    id: string;
    fullName: string;
    studentCode: string;
    branchName?: string;
    classBatchName?: string | null;
  }[];
  metaText: string;
}

export interface ListManagedUsersParams {
  instituteId: string;
  role?: ManagedUserRole | 'ALL';
  branchId?: string;
  classBatchId?: string;
  status?: ManagedCredentialStatus | 'ALL';
  search?: string;
  sortOrder?: ManagedUserSortOrder;
  page?: number;
  limit?: number;
}

function resolveCredentialStatus(params: {
  accountStatus: AccountStatus;
  profileStatus?: AccountStatus;
  mustChangePassword: boolean;
}): ManagedCredentialStatus {
  if (params.accountStatus !== 'ACTIVE' || (params.profileStatus && params.profileStatus !== 'ACTIVE')) {
    return 'INACTIVE';
  }
  return params.mustChangePassword ? 'TEMP_PASSWORD' : 'ACTIVE';
}

function dedupeBranches(
  items: { id: string; name: string; code: string }[]
): { id: string; name: string; code: string }[] {
  const seen = new Map<string, { id: string; name: string; code: string }>();
  for (const b of items) {
    if (!seen.has(b.id)) {
      seen.set(b.id, b);
    }
  }
  return Array.from(seen.values());
}

function dedupeBatches(items: { id: string; name: string }[]): { id: string; name: string }[] {
  const seen = new Map<string, { id: string; name: string }>();
  for (const b of items) {
    if (!seen.has(b.id)) {
      seen.set(b.id, b);
    }
  }
  return Array.from(seen.values());
}

function compareNaturalIds(a: string, b: string): number {
  const partsA = a.match(/\d+|[^\d]+/g) ?? [];
  const partsB = b.match(/\d+|[^\d]+/g) ?? [];
  const len = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < len; i += 1) {
    const segA = partsA[i] ?? '';
    const segB = partsB[i] ?? '';
    if (segA === segB) continue;
    const isNumA = /^\d+$/.test(segA);
    const isNumB = /^\d+$/.test(segB);
    if (isNumA && isNumB) {
      const diff = Number(segA) - Number(segB);
      if (diff !== 0) return diff;
    }
    const upperA = segA.toUpperCase();
    const upperB = segB.toUpperCase();
    if (upperA !== upperB) return upperA < upperB ? -1 : 1;
  }
  return 0;
}

async function collectOwnerManagedUsers(params: {
  instituteId: string;
  role?: ManagedUserRole | 'ALL';
  branchId?: string;
  classBatchId?: string;
  status?: ManagedCredentialStatus | 'ALL';
  search?: string;
  sortOrder?: ManagedUserSortOrder;
}) {
  const branchId = params.branchId && params.branchId !== 'ALL' ? params.branchId : 'ALL';
  const classBatchId =
    params.classBatchId && params.classBatchId !== 'ALL' ? params.classBatchId : 'ALL';

  if (branchId !== 'ALL') {
    await assertInstituteBranch(params.instituteId, branchId);
  }
  if (classBatchId !== 'ALL') {
    assertValidObjectId(classBatchId, 'classBatchId');
    const batchExists = await ClassBatchModel.exists({
      _id: classBatchId,
      instituteId: params.instituteId
    });
    if (!batchExists) {
      throw new AppError(404, 'CLASS_BATCH_NOT_FOUND', 'Class/Batch not found in your institute');
    }
  }

  const [branches, batches, students, teacherProfiles, teacherAssignments, users, guardianLinks] =
    await Promise.all([
      BranchModel.find({ instituteId: params.instituteId }).select('name code').lean(),
      ClassBatchModel.find({ instituteId: params.instituteId }).select('name code branchId').lean(),
      StudentModel.find({ instituteId: params.instituteId })
        .select(
          'userId branchId classBatchId studentCode fullName phone email guardianName guardianPhone guardianRelation enrollmentStatus'
        )
        .lean(),
      TeacherProfileModel.find({ instituteId: params.instituteId })
        .select('userId branchIds qualification status')
        .lean(),
      TeacherAssignmentModel.find({ instituteId: params.instituteId, status: 'ACTIVE' })
        .select('teacherId branchId classBatchId')
        .lean(),
      UserModel.find({
        instituteId: params.instituteId,
        role: { $in: ['STUDENT', 'TEACHER', 'PARENT'] }
      })
        .select('+encryptedPassword')
        .lean(),
      GuardianLinkModel.find({ instituteId: params.instituteId, status: 'ACTIVE' })
        .select('parentUserId studentId relationship')
        .lean()
    ]);

  const branchMap = new Map(
    branches.map((b) => [b._id.toString(), { id: b._id.toString(), name: b.name, code: b.code }])
  );
  const batchMap = new Map(
    batches.map((c) => [c._id.toString(), { id: c._id.toString(), name: c.name }])
  );
  const userMap = new Map(users.map((u) => [u._id.toString(), u]));
  const studentMap = new Map(students.map((s) => [s._id.toString(), s]));

  const allScopedItems: ManagedUserItem[] = [];

  // 1. Students (both provisioned and not-yet-provisioned)
  for (const s of students) {
    const sBranchId = s.branchId.toString();
    const sBatchId = s.classBatchId ? s.classBatchId.toString() : null;
    if (branchId !== 'ALL' && sBranchId !== branchId) continue;
    if (classBatchId !== 'ALL' && sBatchId !== classBatchId) continue;

    const branchObj = branchMap.get(sBranchId);
    const batchObj = sBatchId ? batchMap.get(sBatchId) : undefined;
    const user = s.userId ? userMap.get(s.userId.toString()) : undefined;
    const canProvision = s.enrollmentStatus !== 'DROPPED' && s.enrollmentStatus !== 'INACTIVE';

    if (user) {
      const password = decryptCredentialSecret(user.encryptedPassword);
      allScopedItems.push({
        id: `user:${user._id.toString()}`,
        role: 'STUDENT',
        userId: user._id.toString(),
        studentId: s._id.toString(),
        name: s.fullName,
        loginId: user.loginId ?? s.studentCode,
        email: user.email ?? s.email,
        phone: user.phone ?? s.phone,
        password,
        hasStoredPassword: password !== null,
        passwordResetRequired: password === null,
        accountStatus: user.status,
        enrollmentStatus: s.enrollmentStatus,
        credentialStatus: resolveCredentialStatus({
          accountStatus: user.status,
          mustChangePassword: user.mustChangePassword
        }),
        mustChangePassword: user.mustChangePassword,
        canProvision,
        lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
        branches: branchObj ? [branchObj] : [],
        classBatches: batchObj ? [batchObj] : [],
        metaText: [s.studentCode, batchObj?.name, branchObj?.name].filter(Boolean).join(' • ')
      });
    } else {
      allScopedItems.push({
        id: `unprovisioned-student:${s._id.toString()}`,
        role: 'STUDENT',
        userId: null,
        studentId: s._id.toString(),
        name: s.fullName,
        loginId: s.studentCode,
        email: s.email,
        phone: s.phone,
        password: null,
        hasStoredPassword: false,
        passwordResetRequired: false,
        accountStatus: null,
        enrollmentStatus: s.enrollmentStatus,
        credentialStatus: 'NOT_SET',
        mustChangePassword: false,
        canProvision,
        lastLoginAt: null,
        branches: branchObj ? [branchObj] : [],
        classBatches: batchObj ? [batchObj] : [],
        metaText: [s.studentCode, batchObj?.name, branchObj?.name].filter(Boolean).join(' • ')
      });
    }
  }

  // 2. Teachers
  const assignmentsByTeacher = new Map<string, { branchIds: Set<string>; batchIds: Set<string> }>();
  for (const a of teacherAssignments) {
    const tid = a.teacherId.toString();
    let entry = assignmentsByTeacher.get(tid);
    if (!entry) {
      entry = { branchIds: new Set(), batchIds: new Set() };
      assignmentsByTeacher.set(tid, entry);
    }
    entry.branchIds.add(a.branchId.toString());
    entry.batchIds.add(a.classBatchId.toString());
  }

  for (const profile of teacherProfiles) {
    const user = userMap.get(profile.userId.toString());
    if (!user) continue;

    const teacherBranchIds = profile.branchIds.map((b) => b.toString());
    const assignmentMeta = assignmentsByTeacher.get(profile._id.toString());
    if (branchId !== 'ALL' && !teacherBranchIds.includes(branchId)) continue;
    if (classBatchId !== 'ALL' && !assignmentMeta?.batchIds.has(classBatchId)) continue;

    const teacherBranches = teacherBranchIds
      .map((id) => branchMap.get(id))
      .filter((b): b is { id: string; name: string; code: string } => Boolean(b));
    const teacherBatches = Array.from(assignmentMeta?.batchIds ?? [])
      .map((id) => batchMap.get(id))
      .filter((b): b is { id: string; name: string } => Boolean(b));

    const password = decryptCredentialSecret(user.encryptedPassword);
    allScopedItems.push({
      id: `user:${user._id.toString()}`,
      role: 'TEACHER',
      userId: user._id.toString(),
      teacherId: profile._id.toString(),
      name: user.name,
      loginId: user.loginId ?? user.email ?? null,
      email: user.email,
      phone: user.phone,
      password,
      hasStoredPassword: password !== null,
      passwordResetRequired: password === null,
      accountStatus: user.status,
      credentialStatus: resolveCredentialStatus({
        accountStatus: user.status,
        profileStatus: profile.status,
        mustChangePassword: user.mustChangePassword
      }),
      mustChangePassword: user.mustChangePassword,
      canProvision: true,
      lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null,
      branches: teacherBranches,
      classBatches: teacherBatches,
      metaText: [
        profile.qualification || 'Teacher',
        teacherBranches.map((b) => b.name).join(', ')
      ]
        .filter(Boolean)
        .join(' • ')
    });
  }

  // 3. Parents (provisioned via GuardianLink + unprovisioned guardian groups)
  const linksByParent = new Map<string, string[]>();
  const linkedStudentIds = new Set<string>();
  for (const link of guardianLinks) {
    const pId = link.parentUserId.toString();
    const sId = link.studentId.toString();
    linkedStudentIds.add(sId);
    const list = linksByParent.get(pId) ?? [];
    list.push(sId);
    linksByParent.set(pId, list);
  }

  const existingParentUsers = users.filter((u) => u.role === 'PARENT');
  const existingParentPhones = new Set(
    existingParentUsers.map((u) => normalizePhone(u.phone ?? '')).filter(Boolean)
  );

  for (const parentUser of existingParentUsers) {
    const childIds = linksByParent.get(parentUser._id.toString()) ?? [];
    const linkedChildren = childIds
      .map((id) => studentMap.get(id))
      .filter((s): s is NonNullable<typeof s> => Boolean(s));

    const matchesBranch =
      branchId === 'ALL' || linkedChildren.some((c) => c.branchId.toString() === branchId);
    const matchesBatch =
      classBatchId === 'ALL' ||
      linkedChildren.some((c) => c.classBatchId?.toString() === classBatchId);

    if (!matchesBranch || !matchesBatch) continue;

    const parentBranches = dedupeBranches(
      linkedChildren
        .map((c) => branchMap.get(c.branchId.toString()))
        .filter((b): b is { id: string; name: string; code: string } => Boolean(b))
    );
    const parentBatches = dedupeBatches(
      linkedChildren
        .map((c) => (c.classBatchId ? batchMap.get(c.classBatchId.toString()) : undefined))
        .filter((b): b is { id: string; name: string } => Boolean(b))
    );

    const password = decryptCredentialSecret(parentUser.encryptedPassword);
    const linkedSummary = linkedChildren.map((c) => ({
      id: c._id.toString(),
      fullName: c.fullName,
      studentCode: c.studentCode,
      branchName: branchMap.get(c.branchId.toString())?.name,
      classBatchName: c.classBatchId ? batchMap.get(c.classBatchId.toString())?.name ?? null : null
    }));

    allScopedItems.push({
      id: `user:${parentUser._id.toString()}`,
      role: 'PARENT',
      userId: parentUser._id.toString(),
      studentId: linkedChildren[0]?._id.toString(),
      name: parentUser.name,
      loginId: parentUser.loginId ?? null,
      email: parentUser.email,
      phone: parentUser.phone,
      password,
      hasStoredPassword: password !== null,
      passwordResetRequired: password === null,
      accountStatus: parentUser.status,
      credentialStatus: resolveCredentialStatus({
        accountStatus: parentUser.status,
        mustChangePassword: parentUser.mustChangePassword
      }),
      mustChangePassword: parentUser.mustChangePassword,
      canProvision: linkedChildren.some(
        (c) => c.enrollmentStatus === 'ACTIVE' || c.enrollmentStatus === 'COMPLETED'
      ),
      lastLoginAt: parentUser.lastLoginAt ? parentUser.lastLoginAt.toISOString() : null,
      branches: parentBranches,
      classBatches: parentBatches,
      linkedStudents: linkedSummary,
      metaText:
        linkedSummary.length > 0
          ? `Children: ${linkedSummary.map((c) => `${c.fullName} (${c.studentCode})`).join(', ')}`
          : 'No active linked students'
    });
  }

  // Group unprovisioned guardians by normalized guardianPhone
  const unprovisionedGroups = new Map<string, typeof students>();
  for (const s of students) {
    if (s.enrollmentStatus !== 'ACTIVE' && s.enrollmentStatus !== 'COMPLETED') continue;
    if (linkedStudentIds.has(s._id.toString())) continue;
    const normGuardianPhone = normalizePhone(s.guardianPhone);
    if (normGuardianPhone && existingParentPhones.has(normGuardianPhone)) continue;

    const groupKey = normGuardianPhone || `student:${s._id.toString()}`;
    const group = unprovisionedGroups.get(groupKey) ?? [];
    group.push(s);
    unprovisionedGroups.set(groupKey, group);
  }

  for (const group of unprovisionedGroups.values()) {
    const first = group[0];
    if (!first) continue;

    const matchesBranch =
      branchId === 'ALL' || group.some((c) => c.branchId.toString() === branchId);
    const matchesBatch =
      classBatchId === 'ALL' || group.some((c) => c.classBatchId?.toString() === classBatchId);
    if (!matchesBranch || !matchesBatch) continue;

    const parentBranches = dedupeBranches(
      group
        .map((c) => branchMap.get(c.branchId.toString()))
        .filter((b): b is { id: string; name: string; code: string } => Boolean(b))
    );
    const parentBatches = dedupeBatches(
      group
        .map((c) => (c.classBatchId ? batchMap.get(c.classBatchId.toString()) : undefined))
        .filter((b): b is { id: string; name: string } => Boolean(b))
    );
    const linkedSummary = group.map((c) => ({
      id: c._id.toString(),
      fullName: c.fullName,
      studentCode: c.studentCode,
      branchName: branchMap.get(c.branchId.toString())?.name,
      classBatchName: c.classBatchId ? batchMap.get(c.classBatchId.toString())?.name ?? null : null
    }));

    allScopedItems.push({
      id: `unprovisioned-parent:${first._id.toString()}`,
      role: 'PARENT',
      userId: null,
      studentId: first._id.toString(),
      name: first.guardianName,
      loginId: null,
      phone: first.guardianPhone,
      password: null,
      hasStoredPassword: false,
      passwordResetRequired: false,
      accountStatus: null,
      credentialStatus: 'NOT_SET',
      mustChangePassword: false,
      canProvision: true,
      lastLoginAt: null,
      branches: parentBranches,
      classBatches: parentBatches,
      linkedStudents: linkedSummary,
      metaText: `Guardian of ${linkedSummary.map((c) => `${c.fullName} (${c.studentCode})`).join(', ')}`
    });
  }

  const byRole = {
    ALL: allScopedItems.length,
    STUDENT: allScopedItems.filter((i) => i.role === 'STUDENT').length,
    TEACHER: allScopedItems.filter((i) => i.role === 'TEACHER').length,
    PARENT: allScopedItems.filter((i) => i.role === 'PARENT').length
  };

  const roleFilter = params.role ?? 'ALL';
  const roleFiltered =
    roleFilter === 'ALL' ? allScopedItems : allScopedItems.filter((i) => i.role === roleFilter);

  const byStatus = {
    ALL: roleFiltered.length,
    ACTIVE: roleFiltered.filter((i) => i.credentialStatus === 'ACTIVE').length,
    TEMP_PASSWORD: roleFiltered.filter((i) => i.credentialStatus === 'TEMP_PASSWORD').length,
    NOT_SET: roleFiltered.filter((i) => i.credentialStatus === 'NOT_SET').length,
    INACTIVE: roleFiltered.filter((i) => i.credentialStatus === 'INACTIVE').length
  };

  const statusFilter = params.status ?? 'ALL';
  const statusFiltered =
    statusFilter === 'ALL'
      ? roleFiltered
      : roleFiltered.filter((i) => i.credentialStatus === statusFilter);

  const searchLower = params.search?.trim().toLowerCase();
  const searched = searchLower
    ? statusFiltered.filter((item) => {
        if (item.name.toLowerCase().includes(searchLower)) return true;
        if (item.loginId?.toLowerCase().includes(searchLower)) return true;
        if (item.email?.toLowerCase().includes(searchLower)) return true;
        if (item.phone?.toLowerCase().includes(searchLower)) return true;
        if (item.metaText.toLowerCase().includes(searchLower)) return true;
        if (
          item.linkedStudents?.some(
            (c) =>
              c.fullName.toLowerCase().includes(searchLower) ||
              c.studentCode.toLowerCase().includes(searchLower)
          )
        ) {
          return true;
        }
        return false;
      })
    : statusFiltered;

  const sortOrder: ManagedUserSortOrder = params.sortOrder === 'desc' ? 'desc' : 'asc';
  searched.sort((a, b) => {
    const idA = a.loginId?.trim() ?? '';
    const idB = b.loginId?.trim() ?? '';
    // Keep provisioned accounts with Login IDs ahead of unprovisioned accounts without IDs
    if (idA && !idB) return -1;
    if (!idA && idB) return 1;
    if (idA && idB) {
      const idCmp = compareNaturalIds(idA, idB);
      if (idCmp !== 0) {
        return sortOrder === 'desc' ? -idCmp : idCmp;
      }
    }
    const nameCmp = a.name.localeCompare(b.name, undefined, { sensitivity: 'base' });
    if (nameCmp !== 0) {
      return sortOrder === 'desc' ? -nameCmp : nameCmp;
    }
    return a.id.localeCompare(b.id);
  });

  return {
    items: searched,
    summary: {
      total: allScopedItems.length,
      byRole,
      byStatus
    }
  };
}

export async function listOwnerManagedUsers(params: ListManagedUsersParams) {
  const { items, summary } = await collectOwnerManagedUsers(params);
  const { page, limit, skip } = buildPagination(params.page, params.limit ?? 50);
  const paged = items.slice(skip, skip + limit);

  return {
    ...toPaginatedResult(paged, items.length, page, limit),
    summary
  };
}

export async function issueOrResetManagedUserCredentials(params: {
  instituteId: string;
  actorUserId: string;
  role: ManagedUserRole;
  userId?: string;
  studentId?: string;
  teacherId?: string;
  sendVia?: 'NONE' | 'SMS' | 'WHATSAPP';
  customPassword?: string;
}) {
  if (params.role === 'STUDENT') {
    let studentId = params.studentId;
    if (!studentId && params.userId) {
      assertValidObjectId(params.userId, 'userId');
      const student = await StudentModel.findOne({
        instituteId: params.instituteId,
        userId: params.userId
      })
        .select('_id')
        .lean();
      studentId = student?._id.toString();
    }
    if (!studentId) {
      throw new AppError(400, 'STUDENT_ID_REQUIRED', 'Student identifier is required');
    }
    return issueStudentCredentials({
      instituteId: params.instituteId,
      actorUserId: params.actorUserId,
      studentId,
      sendVia: params.sendVia,
      customPassword: params.customPassword
    });
  }

  if (params.role === 'TEACHER') {
    let teacherId = params.teacherId;
    if (!teacherId && params.userId) {
      assertValidObjectId(params.userId, 'userId');
      const profile = await TeacherProfileModel.findOne({
        instituteId: params.instituteId,
        userId: params.userId
      })
        .select('_id')
        .lean();
      teacherId = profile?._id.toString();
    }
    if (!teacherId) {
      throw new AppError(400, 'TEACHER_ID_REQUIRED', 'Teacher identifier is required');
    }
    return resetTeacherCredentials({
      instituteId: params.instituteId,
      actorUserId: params.actorUserId,
      teacherId,
      customPassword: params.customPassword
    });
  }

  // PARENT
  let studentId = params.studentId;
  if (!studentId && params.userId) {
    assertValidObjectId(params.userId, 'userId');
    const link = await GuardianLinkModel.findOne({
      instituteId: params.instituteId,
      parentUserId: params.userId,
      status: 'ACTIVE'
    })
      .select('studentId')
      .lean();
    studentId = link?.studentId.toString();
  }
  if (!studentId) {
    throw new AppError(
      400,
      'STUDENT_ID_REQUIRED',
      'At least one linked student is required to reset parent credentials'
    );
  }
  return issueParentCredentials({
    instituteId: params.instituteId,
    actorUserId: params.actorUserId,
    studentId,
    sendVia: params.sendVia,
    customPassword: params.customPassword
  });
}

export async function updateManagedUserStatus(params: {
  instituteId: string;
  actorUserId: string;
  userId: string;
  status: 'ACTIVE' | 'INACTIVE';
}) {
  assertValidObjectId(params.userId, 'userId');

  const user = await UserModel.findOne({
    _id: params.userId,
    instituteId: params.instituteId,
    role: { $in: ['STUDENT', 'TEACHER', 'PARENT'] }
  });

  if (!user) {
    throw new AppError(404, 'USER_NOT_FOUND', 'Managed user account not found in your institute');
  }

  await runInTransaction(async (session) => {
    user.status = params.status;
    await user.save(session ? { session } : undefined);

    if (user.role === 'TEACHER') {
      await TeacherProfileModel.updateOne(
        { instituteId: params.instituteId, userId: user._id },
        { $set: { status: params.status } },
        session ? { session } : undefined
      );
    }

    if (params.status !== 'ACTIVE') {
      await RefreshTokenModel.updateMany(
        { userId: user._id, revokedAt: { $exists: false } },
        { $set: { revokedAt: new Date() } },
        session ? { session } : undefined
      );
    }

    await recordAuditLog({
      instituteId: params.instituteId,
      actorUserId: params.actorUserId,
      actorRole: 'OWNER',
      action: params.status === 'ACTIVE' ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
      targetType: 'User',
      targetId: user._id.toString(),
      metadata: { role: user.role, status: params.status },
      session
    });
  });

  return {
    userId: user._id.toString(),
    role: user.role as ManagedUserRole,
    status: user.status
  };
}

export async function exportOwnerManagedUsersCsv(
  params: Omit<ListManagedUsersParams, 'page' | 'limit'> & { actorUserId: string }
): Promise<string> {
  const { items } = await collectOwnerManagedUsers(params);

  const headers = [
    'Role',
    'Name',
    'Login ID',
    'Email',
    'Phone',
    'Password',
    'Branches',
    'Class'
  ];

  const rows = items.map((item) => [
    item.role,
    item.name,
    item.loginId ?? '',
    item.email ?? '',
    item.phone ?? '',
    item.password ?? (item.passwordResetRequired ? 'RESET_REQUIRED' : 'NOT_SET'),
    item.branches.map((b) => b.name).join('; '),
    item.classBatches.map((c) => c.name).join('; ')
  ]);

  await recordAuditLog({
    instituteId: params.instituteId,
    branchId: params.branchId && params.branchId !== 'ALL' ? params.branchId : null,
    actorUserId: params.actorUserId,
    actorRole: 'OWNER',
    action: 'CREDENTIALS_EXPORTED',
    targetType: 'User',
    metadata: {
      role: params.role ?? 'ALL',
      status: params.status ?? 'ALL',
      count: items.length
    }
  });

  return buildSafeCsv(headers, rows);
}
