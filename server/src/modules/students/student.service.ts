import argon2 from 'argon2';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { runInTransaction } from '../../config/db.js';
import { getEnv } from '../../config/env.js';
import { assertInstituteBranch, assertValidObjectId } from '../../middleware/authorize.js';
import { AppError } from '../../middleware/errorHandler.js';
import { ClassBatchModel } from '../../models/ClassBatch.js';
import type { EnrollmentStatus } from '../../models/enums.js';
import { GuardianLinkModel } from '../../models/GuardianLink.js';
import { InstallmentModel } from '../../models/Installment.js';
import { InstituteModel } from '../../models/Institute.js';
import { NotificationLogModel } from '../../models/NotificationLog.js';
import { PaymentModel } from '../../models/Payment.js';
import { RefreshTokenModel } from '../../models/RefreshToken.js';
import { StudentModel, type IStudent } from '../../models/Student.js';
import { StudentFeeModel } from '../../models/StudentFee.js';
import { UserModel } from '../../models/User.js';
import { encryptCredentialSecret } from '../../utils/credentialVault.js';
import { buildPagination, toPaginatedResult } from '../../utils/pagination.js';
import { buildTrailingPhoneRegex, normalizePhone, phonesMatch } from '../../utils/phone.js';
import { recordAuditLog } from '../audit/audit.service.js';
import { resolveNotificationProvider } from '../notifications/notification.provider.js';

export interface CreateStudentInput {
  instituteId: string;
  actorUserId: string;
  branchId: string;
  classBatchId?: string | null;
  studentCode?: string;
  fullName: string;
  phone: string;
  email?: string;
  guardianName: string;
  guardianPhone: string;
  guardianRelation?: string;
  enrollmentStatus?: EnrollmentStatus;
  admissionDate?: Date;
  notes?: string;
}

export interface UpdateStudentInput {
  instituteId: string;
  actorUserId: string;
  studentId: string;
  branchId?: string;
  classBatchId?: string | null;
  fullName?: string;
  phone?: string;
  email?: string;
  guardianName?: string;
  guardianPhone?: string;
  guardianRelation?: string;
  enrollmentStatus?: EnrollmentStatus;
  admissionDate?: Date;
  notes?: string;
}

export function buildClassStudentCodeBase(institutePrefix: string, classBatchCode: string): string {
  const cleanInst = institutePrefix.trim().toUpperCase() || 'KSPX';
  const cleanClass =
    classBatchCode
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'CLS';
  const maxClassLen = Math.max(6, 40 - cleanInst.length - 6);
  return `${cleanInst}-${cleanClass.slice(0, maxClassLen)}`;
}

export function getNextSequenceForBase(basePrefix: string, existingCodes: Iterable<string>): number {
  const escaped = basePrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`^${escaped}-(\\d+)$`, 'i');
  let maxSeq = 0;
  for (const code of existingCodes) {
    const match = pattern.exec(code.trim());
    if (match?.[1]) {
      const parsed = Number.parseInt(match[1], 10);
      if (Number.isFinite(parsed) && parsed > maxSeq) {
        maxSeq = parsed;
      }
    }
  }
  return maxSeq + 1;
}

export function formatClassStudentCode(basePrefix: string, seq: number): string {
  return `${basePrefix}-${String(seq).padStart(3, '0')}`;
}

export async function generateNextStudentCode(
  instituteId: string,
  session?: mongoose.ClientSession | null,
  classBatchCode?: string | null
): Promise<string> {
  if (classBatchCode?.trim()) {
    const institute = await InstituteModel.findById(instituteId)
      .select('settings.studentCodePrefix')
      .session(session ?? null)
      .lean();
    if (!institute) {
      throw new AppError(404, 'INSTITUTE_NOT_FOUND', 'Institute not found');
    }
    const prefix = institute.settings?.studentCodePrefix || 'KSPX';
    const basePrefix = buildClassStudentCodeBase(prefix, classBatchCode);
    const escaped = basePrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const existing = await StudentModel.find({
      instituteId,
      studentCode: new RegExp(`^${escaped}-\\d+$`, 'i')
    })
      .select('studentCode')
      .session(session ?? null)
      .lean();

    const nextSeq = getNextSequenceForBase(
      basePrefix,
      existing.map((s) => s.studentCode)
    );
    for (let attempt = 0; attempt < 50; attempt += 1) {
      const candidate = formatClassStudentCode(basePrefix, nextSeq + attempt);
      const exists = await StudentModel.exists({ instituteId, studentCode: candidate }).session(
        session ?? null
      );
      if (!exists) {
        return candidate;
      }
    }
    throw new AppError(409, 'STUDENT_CODE_EXHAUSTED', 'Unable to allocate unique student code');
  }

  for (let attempt = 0; attempt < 50; attempt += 1) {
    // TODO — product decision required: finalize student-code format/rules (Context.md §7)
    const institute = await InstituteModel.findByIdAndUpdate(
      instituteId,
      { $inc: { 'settings.studentCodeNextSeq': 1 } },
      { session: session ?? undefined, returnDocument: 'before' }
    ).lean();

    if (!institute) {
      throw new AppError(404, 'INSTITUTE_NOT_FOUND', 'Institute not found');
    }
    const prefix = institute.settings?.studentCodePrefix || 'KSPX';
    const seq = institute.settings?.studentCodeNextSeq ?? 1;
    const candidate = `${prefix}-${String(seq).padStart(4, '0')}`;

    const exists = await StudentModel.exists({ instituteId, studentCode: candidate }).session(
      session ?? null
    );
    if (!exists) {
      return candidate;
    }
  }

  throw new AppError(409, 'STUDENT_CODE_EXHAUSTED', 'Unable to allocate unique student code');
}

async function generateNextParentLoginId(
  instituteId: string,
  session?: mongoose.ClientSession | null
): Promise<string> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const institute = await InstituteModel.findByIdAndUpdate(
      instituteId,
      { $inc: { 'settings.parentCodeNextSeq': 1 } },
      { session: session ?? undefined, returnDocument: 'before' }
    ).lean();

    if (!institute) {
      throw new AppError(404, 'INSTITUTE_NOT_FOUND', 'Institute not found');
    }
    const prefix = institute.settings?.studentCodePrefix || 'KSPX';
    const seq = institute.settings?.parentCodeNextSeq ?? 1;
    const candidate = `${prefix}-P-${String(seq).padStart(4, '0')}`;

    const exists = await UserModel.exists({ loginId: candidate }).session(session ?? null);
    if (!exists) {
      return candidate;
    }
  }

  throw new AppError(409, 'PARENT_CODE_EXHAUSTED', 'Unable to allocate unique parent login ID');
}

async function assertClassBatchInBranch(
  instituteId: string,
  branchId: string,
  classBatchId?: string | null
) {
  if (!classBatchId) return null;
  assertValidObjectId(classBatchId, 'classBatchId');
  const batch = await ClassBatchModel.findOne({
    _id: classBatchId,
    instituteId,
    branchId
  }).lean();
  if (!batch) {
    throw new AppError(
      404,
      'CLASS_BATCH_NOT_FOUND',
      'Class/Batch not found in the selected branch'
    );
  }
  return batch;
}

function formatStudentBase(
  student: IStudent,
  branchMap?: Map<string, string>,
  batchMap?: Map<string, string>,
  feeSummary?: {
    totalPayablePaise: number;
    totalPaidPaise: number;
    outstandingPaise: number;
    overduePaise: number;
  }
) {
  const bId = student.branchId.toString();
  const cId = student.classBatchId ? student.classBatchId.toString() : null;
  return {
    id: student._id.toString(),
    instituteId: student.instituteId.toString(),
    branchId: bId,
    branchName: branchMap?.get(bId),
    classBatchId: cId,
    classBatchName: cId ? batchMap?.get(cId) ?? null : null,
    studentCode: student.studentCode,
    fullName: student.fullName,
    phone: student.phone,
    email: student.email,
    guardianName: student.guardianName,
    guardianPhone: student.guardianPhone,
    guardianRelation: student.guardianRelation,
    enrollmentStatus: student.enrollmentStatus,
    admissionDate: student.admissionDate.toISOString(),
    notes: student.notes,
    ...(feeSummary ? { feeSummary } : {})
  };
}

export async function listStudents(params: {
  instituteId: string;
  branchId?: string;
  classBatchId?: string;
  enrollmentStatus?: EnrollmentStatus | 'ALL';
  search?: string;
  page?: number;
  limit?: number;
}) {
  const query: Record<string, unknown> = { instituteId: params.instituteId };

  if (params.branchId && params.branchId !== 'ALL') {
    await assertInstituteBranch(params.instituteId, params.branchId);
    query.branchId = params.branchId;
  }

  if (params.classBatchId) {
    assertValidObjectId(params.classBatchId, 'classBatchId');
    query.classBatchId = params.classBatchId;
  }

  if (params.enrollmentStatus && params.enrollmentStatus !== 'ALL') {
    query.enrollmentStatus = params.enrollmentStatus;
  }

  if (params.search?.trim()) {
    const escaped = params.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    query.$or = [
      { fullName: regex },
      { studentCode: regex },
      { phone: regex },
      { guardianName: regex },
      { guardianPhone: regex }
    ];
  }

  const { page, limit, skip } = buildPagination(params.page, params.limit);
  const [students, total] = await Promise.all([
    StudentModel.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate<{ branchId: { _id: mongoose.Types.ObjectId; name: string } }>('branchId', 'name')
      .populate<{ classBatchId: { _id: mongoose.Types.ObjectId; name: string } | null }>(
        'classBatchId',
        'name'
      )
      .lean(),
    StudentModel.countDocuments(query)
  ]);

  const studentIds = students.map((s) => s._id);
  const now = new Date();
  const [feeAgg, overdueInstAgg, overdueFullAgg] = await Promise.all([
    StudentFeeModel.aggregate<{
      _id: mongoose.Types.ObjectId;
      totalPayablePaise: number;
      totalPaidPaise: number;
    }>([
      {
        $match: {
          instituteId: new mongoose.Types.ObjectId(params.instituteId),
          studentId: { $in: studentIds },
          status: { $ne: 'CANCELLED' }
        }
      },
      {
        $group: {
          _id: '$studentId',
          totalPayablePaise: { $sum: '$totalAmountPaise' },
          totalPaidPaise: { $sum: '$paidAmountPaise' }
        }
      }
    ]),
    InstallmentModel.aggregate<{ _id: mongoose.Types.ObjectId; overduePaise: number }>([
      {
        $match: {
          instituteId: new mongoose.Types.ObjectId(params.instituteId),
          studentId: { $in: studentIds },
          status: { $in: ['PENDING', 'PARTIAL'] },
          dueDate: { $lt: now }
        }
      },
      {
        $group: {
          _id: '$studentId',
          overduePaise: { $sum: { $subtract: ['$amountPaise', '$paidPaise'] } }
        }
      }
    ]),
    StudentFeeModel.aggregate<{ _id: mongoose.Types.ObjectId; overduePaise: number }>([
      {
        $match: {
          instituteId: new mongoose.Types.ObjectId(params.instituteId),
          studentId: { $in: studentIds },
          paymentMode: 'FULL',
          status: { $in: ['PENDING', 'PARTIAL'] },
          dueDate: { $lt: now }
        }
      },
      {
        $group: {
          _id: '$studentId',
          overduePaise: { $sum: { $subtract: ['$totalAmountPaise', '$paidAmountPaise'] } }
        }
      }
    ])
  ]);

  const feeMap = new Map(feeAgg.map((f) => [f._id.toString(), f]));
  const overdueMap = new Map<string, number>();
  for (const row of [...overdueInstAgg, ...overdueFullAgg]) {
    const key = row._id.toString();
    overdueMap.set(key, (overdueMap.get(key) ?? 0) + row.overduePaise);
  }

  const items = students.map((s) => {
    const sid = s._id.toString();
    const fee = feeMap.get(sid);
    const totalPayablePaise = fee?.totalPayablePaise ?? 0;
    const totalPaidPaise = fee?.totalPaidPaise ?? 0;
    const outstandingPaise = Math.max(0, totalPayablePaise - totalPaidPaise);
    const overduePaise = overdueMap.get(sid) ?? 0;

    return {
      id: sid,
      instituteId: s.instituteId.toString(),
      branchId: s.branchId?._id ? s.branchId._id.toString() : String(s.branchId),
      branchName: s.branchId?.name,
      classBatchId: s.classBatchId?._id ? s.classBatchId._id.toString() : null,
      classBatchName: s.classBatchId?.name ?? null,
      studentCode: s.studentCode,
      fullName: s.fullName,
      phone: s.phone,
      email: s.email,
      guardianName: s.guardianName,
      guardianPhone: s.guardianPhone,
      guardianRelation: s.guardianRelation,
      enrollmentStatus: s.enrollmentStatus,
      admissionDate: s.admissionDate.toISOString(),
      notes: s.notes,
      feeSummary: {
        totalPayablePaise,
        totalPaidPaise,
        outstandingPaise,
        overduePaise
      }
    };
  });

  return toPaginatedResult(items, total, page, limit);
}

export async function createStudent(input: CreateStudentInput) {
  return runInTransaction(async (session) => {
    const branch = await assertInstituteBranch(input.instituteId, input.branchId, {
      requireActive: true,
      session
    });
    const batch = await assertClassBatchInBranch(
      input.instituteId,
      input.branchId,
      input.classBatchId
    );

    const code = input.studentCode?.trim()
      ? input.studentCode.trim().toUpperCase()
      : await generateNextStudentCode(input.instituteId, session, batch?.code);

    const duplicate = await StudentModel.exists({
      instituteId: input.instituteId,
      studentCode: code
    }).session(session);
    if (duplicate) {
      throw new AppError(
        409,
        'STUDENT_CODE_EXISTS',
        `Student code ${code} already exists in this institute`
      );
    }

    const [created] = await StudentModel.create(
      [
        {
          instituteId: input.instituteId,
          branchId: input.branchId,
          classBatchId: input.classBatchId ?? null,
          studentCode: code,
          fullName: input.fullName.trim(),
          phone: input.phone.trim(),
          email: input.email?.trim().toLowerCase(),
          guardianName: input.guardianName.trim(),
          guardianPhone: input.guardianPhone.trim(),
          guardianRelation: input.guardianRelation?.trim(),
          enrollmentStatus: input.enrollmentStatus ?? 'ACTIVE',
          admissionDate: input.admissionDate ?? new Date(),
          notes: input.notes?.trim()
        }
      ],
      session ? { session } : undefined
    );

    if (!created) {
      throw new Error('Failed to create student');
    }

    await recordAuditLog({
      instituteId: input.instituteId,
      branchId: input.branchId,
      actorUserId: input.actorUserId,
      actorRole: 'OWNER',
      action: 'STUDENT_CREATED',
      targetType: 'Student',
      targetId: created._id.toString(),
      metadata: { studentCode: created.studentCode },
      session
    });

    const branchMap = new Map([[branch._id.toString(), branch.name]]);
    const batchMap = batch ? new Map([[batch._id.toString(), batch.name]]) : undefined;

    return formatStudentBase(created.toObject(), branchMap, batchMap, {
      totalPayablePaise: 0,
      totalPaidPaise: 0,
      outstandingPaise: 0,
      overduePaise: 0
    });
  });
}

export async function getStudentDetail(instituteId: string, studentId: string) {
  assertValidObjectId(studentId, 'studentId');
  const student = await StudentModel.findOne({ _id: studentId, instituteId })
    .populate<{ branchId: { _id: mongoose.Types.ObjectId; name: string } }>('branchId', 'name')
    .populate<{ classBatchId: { _id: mongoose.Types.ObjectId; name: string } | null }>(
      'classBatchId',
      'name'
    )
    .lean();

  if (!student) {
    throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found in your institute');
  }

  const now = new Date();
  const [fees, installments, payments, linkedUser, activeGuardianLink] = await Promise.all([
    StudentFeeModel.find({ instituteId, studentId: student._id }).sort({ createdAt: -1 }).lean(),
    InstallmentModel.find({ instituteId, studentId: student._id })
      .sort({ sequenceNumber: 1 })
      .lean(),
    PaymentModel.find({ instituteId, studentId: student._id })
      .sort({ paidAt: -1, createdAt: -1 })
      .lean(),
    student.userId
      ? UserModel.findOne({ _id: student.userId, instituteId })
          .select('loginId status mustChangePassword lastLoginAt')
          .lean()
      : Promise.resolve(null),
    GuardianLinkModel.findOne({
      instituteId,
      studentId: student._id,
      status: 'ACTIVE'
    })
      .select('parentUserId')
      .lean()
  ]);

  const [linkedParentUser, linkedChildrenCount] = activeGuardianLink
    ? await Promise.all([
        UserModel.findOne({
          _id: activeGuardianLink.parentUserId,
          instituteId,
          role: 'PARENT'
        })
          .select('loginId status mustChangePassword lastLoginAt')
          .lean(),
        GuardianLinkModel.countDocuments({
          instituteId,
          parentUserId: activeGuardianLink.parentUserId,
          status: 'ACTIVE'
        })
      ])
    : [null, 0];

  const reversedIds = new Set(
    payments
      .filter((p) => p.entryType === 'REVERSAL' && p.reversesPaymentId)
      .map((p) => p.reversesPaymentId!.toString())
  );

  let totalPayablePaise = 0;
  let totalPaidPaise = 0;
  let overduePaise = 0;

  const installmentsByFee = new Map<string, typeof installments>();
  for (const inst of installments) {
    const key = inst.studentFeeId.toString();
    const arr = installmentsByFee.get(key) ?? [];
    arr.push(inst);
    installmentsByFee.set(key, arr);
  }

  const formattedFees = fees.map((fee) => {
    const feeInsts = installmentsByFee.get(fee._id.toString()) ?? [];
    let feeOverdue = 0;
    if (fee.status !== 'CANCELLED') {
      totalPayablePaise += fee.totalAmountPaise;
      totalPaidPaise += fee.paidAmountPaise;
      if (fee.paymentMode === 'INSTALLMENT') {
        for (const inst of feeInsts) {
          if (inst.paidPaise < inst.amountPaise && inst.dueDate.getTime() < now.getTime()) {
            feeOverdue += inst.amountPaise - inst.paidPaise;
          }
        }
      } else if (
        fee.dueDate &&
        fee.paidAmountPaise < fee.totalAmountPaise &&
        fee.dueDate.getTime() < now.getTime()
      ) {
        feeOverdue = fee.totalAmountPaise - fee.paidAmountPaise;
      }
      overduePaise += feeOverdue;
    }

    return {
      id: fee._id.toString(),
      studentId: fee.studentId.toString(),
      branchId: fee.branchId.toString(),
      feePlanId: fee.feePlanId ? fee.feePlanId.toString() : null,
      sourceType: fee.sourceType,
      title: fee.title,
      currency: fee.currency,
      totalAmountPaise: fee.totalAmountPaise,
      paidAmountPaise: fee.paidAmountPaise,
      outstandingPaise: Math.max(0, fee.totalAmountPaise - fee.paidAmountPaise),
      overduePaise: feeOverdue,
      paymentMode: fee.paymentMode,
      dueDate: fee.dueDate?.toISOString(),
      createdAt: fee.createdAt.toISOString(),
      installments: feeInsts.map((inst) => {
        const remaining = Math.max(0, inst.amountPaise - inst.paidPaise);
        const isOverdue = remaining > 0 && inst.dueDate.getTime() < now.getTime();
        return {
          id: inst._id.toString(),
          studentFeeId: inst.studentFeeId.toString(),
          sequenceNumber: inst.sequenceNumber,
          label: inst.label,
          dueDate: inst.dueDate.toISOString(),
          amountPaise: inst.amountPaise,
          paidPaise: inst.paidPaise,
          remainingPaise: remaining,
          status: isOverdue ? ('OVERDUE' as const) : inst.status
        };
      })
    };
  });

  return {
    student: {
      id: student._id.toString(),
      instituteId: student.instituteId.toString(),
      branchId: student.branchId?._id ? student.branchId._id.toString() : String(student.branchId),
      branchName: student.branchId?.name,
      classBatchId: student.classBatchId?._id ? student.classBatchId._id.toString() : null,
      classBatchName: student.classBatchId?.name ?? null,
      studentCode: student.studentCode,
      fullName: student.fullName,
      phone: student.phone,
      email: student.email,
      guardianName: student.guardianName,
      guardianPhone: student.guardianPhone,
      guardianRelation: student.guardianRelation,
      enrollmentStatus: student.enrollmentStatus,
      admissionDate: student.admissionDate.toISOString(),
      notes: student.notes,
      credentialStatus: {
        provisioned: Boolean(linkedUser),
        loginId: linkedUser?.loginId ?? student.studentCode,
        accountStatus: linkedUser?.status ?? null,
        mustChangePassword: linkedUser?.mustChangePassword ?? false,
        lastLoginAt: linkedUser?.lastLoginAt ? linkedUser.lastLoginAt.toISOString() : null
      },
      parentCredentialStatus: {
        provisioned: Boolean(linkedParentUser),
        loginId: linkedParentUser?.loginId ?? null,
        accountStatus: linkedParentUser?.status ?? null,
        mustChangePassword: linkedParentUser?.mustChangePassword ?? false,
        lastLoginAt: linkedParentUser?.lastLoginAt
          ? linkedParentUser.lastLoginAt.toISOString()
          : null,
        linkedChildrenCount
      },
      feeSummary: {
        totalPayablePaise,
        totalPaidPaise,
        outstandingPaise: Math.max(0, totalPayablePaise - totalPaidPaise),
        overduePaise
      }
    },
    fees: formattedFees,
    payments: payments.map((p) => ({
      id: p._id.toString(),
      studentId: p.studentId.toString(),
      studentFeeId: p.studentFeeId.toString(),
      installmentId: p.installmentId ? p.installmentId.toString() : null,
      branchId: p.branchId.toString(),
      entryType: p.entryType,
      amountPaise: p.amountPaise,
      currency: p.currency,
      method: p.method,
      referenceNumber: p.referenceNumber,
      receiptNumber: p.receiptNumber,
      paidAt: p.paidAt.toISOString(),
      notes: p.notes,
      reversesPaymentId: p.reversesPaymentId ? p.reversesPaymentId.toString() : null,
      isReversed: reversedIds.has(p._id.toString())
    }))
  };
}

export async function updateStudent(input: UpdateStudentInput) {
  assertValidObjectId(input.studentId, 'studentId');
  const student = await StudentModel.findOne({
    _id: input.studentId,
    instituteId: input.instituteId
  });
  if (!student) {
    throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found in your institute');
  }

  let targetBranchId = student.branchId.toString();
  if (input.branchId && input.branchId !== targetBranchId) {
    const existingFeeCount = await StudentFeeModel.countDocuments({
      instituteId: input.instituteId,
      studentId: student._id
    });
    if (existingFeeCount > 0) {
      throw new AppError(
        409,
        'BRANCH_TRANSFER_POLICY_REQUIRED',
        'TODO — product decision required: branch transfer rules for students with fee balances'
      );
    }
    await assertInstituteBranch(input.instituteId, input.branchId, { requireActive: true });
    targetBranchId = input.branchId;
    student.branchId = new mongoose.Types.ObjectId(input.branchId);
    // Reset classBatch when branch changes unless explicitly supplied for target branch
    if (input.classBatchId === undefined) {
      student.classBatchId = null;
    }
  }

  if (input.classBatchId !== undefined) {
    if (input.classBatchId === null) {
      student.classBatchId = null;
    } else {
      await assertClassBatchInBranch(input.instituteId, targetBranchId, input.classBatchId);
      student.classBatchId = new mongoose.Types.ObjectId(input.classBatchId);
    }
  }

  if (input.fullName !== undefined) student.fullName = input.fullName.trim();
  if (input.phone !== undefined) student.phone = input.phone.trim();
  if (input.email !== undefined) student.email = input.email.trim().toLowerCase();
  if (input.guardianName !== undefined) student.guardianName = input.guardianName.trim();
  if (input.guardianPhone !== undefined) student.guardianPhone = input.guardianPhone.trim();
  if (input.guardianRelation !== undefined) {
    student.guardianRelation = input.guardianRelation.trim();
  }
  if (input.enrollmentStatus !== undefined) student.enrollmentStatus = input.enrollmentStatus;
  if (input.admissionDate !== undefined) student.admissionDate = input.admissionDate;
  if (input.notes !== undefined) student.notes = input.notes.trim();

  await student.save();

  await recordAuditLog({
    instituteId: input.instituteId,
    branchId: student.branchId.toString(),
    actorUserId: input.actorUserId,
    actorRole: 'OWNER',
    action: 'STUDENT_UPDATED',
    targetType: 'Student',
    targetId: student._id.toString()
  });

  return getStudentDetail(input.instituteId, student._id.toString());
}

type CredentialDeliveryStatus =
  | 'NOT_REQUESTED'
  | 'SENT'
  | 'SKIPPED_DRY_RUN'
  | 'FAILED'
  | 'OPTED_OUT';

async function dispatchCredentialNotice(params: {
  instituteId: string;
  branchId: mongoose.Types.ObjectId;
  studentId: mongoose.Types.ObjectId;
  recipientType: 'STUDENT' | 'GUARDIAN';
  recipientName: string;
  recipientContact: string;
  templateKey: 'STUDENT_CREDENTIALS' | 'PARENT_CREDENTIALS';
  notificationOptOut?: boolean;
  sendVia: 'NONE' | 'SMS' | 'WHATSAPP';
  variables: Record<string, string>;
}): Promise<CredentialDeliveryStatus> {
  if (params.sendVia === 'NONE') {
    return 'NOT_REQUESTED';
  }

  const provider = resolveNotificationProvider(getEnv().NOTIFICATION_PROVIDER);
  const idempotencyKey = `${params.templateKey.toLowerCase()}:${params.studentId.toString()}:${Date.now()}:${params.sendVia}`;

  if (params.notificationOptOut) {
    await NotificationLogModel.create({
      instituteId: params.instituteId,
      branchId: params.branchId,
      studentId: params.studentId,
      recipientType: params.recipientType,
      recipientName: params.recipientName,
      recipientContact: params.recipientContact,
      channel: params.sendVia,
      provider: provider.name,
      templateKey: params.templateKey,
      templateVersion: 'v1',
      status: 'OPTED_OUT',
      idempotencyKey,
      attempts: 1
    });
    return 'OPTED_OUT';
  }

  const delivery = await provider.send({
    recipientName: params.recipientName,
    recipientContact: params.recipientContact,
    channel: params.sendVia,
    templateKey: params.templateKey,
    templateVersion: 'v1',
    variables: params.variables
  });

  await NotificationLogModel.create({
    instituteId: params.instituteId,
    branchId: params.branchId,
    studentId: params.studentId,
    recipientType: params.recipientType,
    recipientName: params.recipientName,
    recipientContact: params.recipientContact,
    channel: params.sendVia,
    provider: delivery.provider,
    templateKey: params.templateKey,
    templateVersion: 'v1',
    status: delivery.status,
    providerReference: delivery.providerReference,
    idempotencyKey,
    attempts: 1,
    errorMessage: delivery.errorMessage,
    sentAt: delivery.status === 'SENT' ? new Date() : undefined
  });

  return delivery.status;
}

export async function issueStudentCredentials(params: {
  instituteId: string;
  actorUserId: string;
  studentId: string;
  sendVia?: 'NONE' | 'SMS' | 'WHATSAPP';
  customPassword?: string;
}) {
  assertValidObjectId(params.studentId, 'studentId');
  const student = await StudentModel.findOne({
    _id: params.studentId,
    instituteId: params.instituteId
  });

  if (!student) {
    throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found in your institute');
  }

  if (student.enrollmentStatus === 'DROPPED' || student.enrollmentStatus === 'INACTIVE') {
    throw new AppError(
      409,
      'STUDENT_ENROLLMENT_INACTIVE',
      'Cannot issue login credentials for an inactive or dropped student'
    );
  }

  const existingUser = student.userId
    ? await UserModel.findOne({ _id: student.userId, instituteId: params.instituteId }).lean()
    : null;

  const baseLoginId = student.studentCode.trim().toUpperCase();
  const loginCollision = await UserModel.exists({
    loginId: baseLoginId,
    ...(existingUser ? { _id: { $ne: existingUser._id } } : {})
  });
  const loginId = loginCollision
    ? `${baseLoginId}-${params.instituteId.slice(-4).toUpperCase()}`
    : baseLoginId;

  let safeEmail: string | undefined;
  if (student.email) {
    const emailClaimed = await UserModel.exists({
      email: student.email.toLowerCase(),
      ...(existingUser ? { _id: { $ne: existingUser._id } } : {})
    });
    if (!emailClaimed) {
      safeEmail = student.email.toLowerCase();
    }
  }

  const customPwd = params.customPassword?.trim();
  const rawTempPassword = customPwd || `KSPX-${crypto.randomBytes(5).toString('base64url')}`;
  const mustChangePassword = !customPwd;
  const passwordHash = await argon2.hash(rawTempPassword, { type: argon2.argon2id });
  const encryptedPassword = encryptCredentialSecret(rawTempPassword);
  const isReset = Boolean(existingUser);

  const provisionedUserId = await runInTransaction(async (session) => {
    let targetUserId = existingUser?._id;

    if (targetUserId) {
      await UserModel.updateOne(
        { _id: targetUserId, instituteId: params.instituteId },
        {
          $set: {
            name: student.fullName,
            loginId,
            phone: student.phone,
            passwordHash,
            encryptedPassword,
            status: 'ACTIVE',
            mustChangePassword,
            ...(safeEmail ? { email: safeEmail } : {})
          }
        },
        session ? { session } : undefined
      );

      await RefreshTokenModel.updateMany(
        { userId: targetUserId, revokedAt: { $exists: false } },
        { $set: { revokedAt: new Date() } },
        session ? { session } : undefined
      );
    } else {
      const [createdUser] = await UserModel.create(
        [
          {
            name: student.fullName,
            loginId,
            ...(safeEmail ? { email: safeEmail } : {}),
            phone: student.phone,
            passwordHash,
            encryptedPassword,
            role: 'STUDENT',
            instituteId: params.instituteId,
            status: 'ACTIVE',
            mustChangePassword
          }
        ],
        session ? { session } : undefined
      );

      if (!createdUser) {
        throw new Error('Failed to create student user account');
      }

      targetUserId = createdUser._id;
      student.userId = createdUser._id;
      await student.save(session ? { session } : undefined);
    }

    await recordAuditLog({
      instituteId: params.instituteId,
      branchId: student.branchId.toString(),
      actorUserId: params.actorUserId,
      actorRole: 'OWNER',
      action: isReset ? 'STUDENT_CREDENTIALS_RESET' : 'STUDENT_CREDENTIALS_ISSUED',
      targetType: 'Student',
      targetId: student._id.toString(),
      metadata: { loginId, sendVia: params.sendVia ?? 'NONE' },
      session
    });

    return targetUserId.toString();
  });

  const channel = params.sendVia ?? 'NONE';
  const deliveryStatus = await dispatchCredentialNotice({
    instituteId: params.instituteId,
    branchId: student.branchId,
    studentId: student._id,
    recipientType: 'STUDENT',
    recipientName: student.fullName,
    recipientContact: student.phone,
    templateKey: 'STUDENT_CREDENTIALS',
    notificationOptOut: student.notificationOptOut,
    sendVia: channel,
    variables: {
      studentName: student.fullName,
      loginId,
      temporaryPassword: rawTempPassword
    }
  });

  return {
    studentId: student._id.toString(),
    userId: provisionedUserId,
    isReset,
    // Returned once at provisioning/reset time; never stored in plaintext or returned by GETs.
    temporaryCredentialNotice: {
      loginId,
      temporaryPassword: rawTempPassword,
      mustChangePassword,
      deliveryChannel: channel,
      deliveryStatus
    }
  };
}

export async function issueParentCredentials(params: {
  instituteId: string;
  actorUserId: string;
  studentId: string;
  sendVia?: 'NONE' | 'SMS' | 'WHATSAPP';
  customPassword?: string;
}) {
  assertValidObjectId(params.studentId, 'studentId');
  const student = await StudentModel.findOne({
    _id: params.studentId,
    instituteId: params.instituteId
  });

  if (!student) {
    throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found in your institute');
  }

  if (student.enrollmentStatus === 'DROPPED' || student.enrollmentStatus === 'INACTIVE') {
    throw new AppError(
      409,
      'STUDENT_ENROLLMENT_INACTIVE',
      'Cannot issue parent login credentials for an inactive or dropped student'
    );
  }

  const normalizedGuardianPhone = normalizePhone(student.guardianPhone);
  const trailingRegex = buildTrailingPhoneRegex(student.guardianPhone);

  // Locate existing parent account either via this student's active GuardianLink
  // or by matching guardian phone within the same institute (multi-child family).
  const existingLink = await GuardianLinkModel.findOne({
    instituteId: params.instituteId,
    studentId: student._id,
    status: 'ACTIVE'
  }).lean();

  let existingParent = existingLink
    ? await UserModel.findOne({
        _id: existingLink.parentUserId,
        instituteId: params.instituteId,
        role: 'PARENT'
      }).lean()
    : null;

  if (!existingParent && trailingRegex) {
    const phoneCandidates = await UserModel.find({
      instituteId: params.instituteId,
      role: 'PARENT',
      phone: trailingRegex
    }).lean();
    existingParent =
      phoneCandidates.find((u) => u.phone && phonesMatch(u.phone, student.guardianPhone)) ?? null;
  }

  // Find all active/completed siblings in the same institute sharing the guardian phone.
  const siblingCandidates = trailingRegex
    ? await StudentModel.find({
        instituteId: params.instituteId,
        enrollmentStatus: { $in: ['ACTIVE', 'COMPLETED'] },
        guardianPhone: trailingRegex
      })
        .select('_id guardianPhone guardianRelation')
        .lean()
    : [];

  const siblingMap = new Map<string, { _id: mongoose.Types.ObjectId; guardianRelation?: string }>();
  siblingMap.set(student._id.toString(), {
    _id: student._id,
    guardianRelation: student.guardianRelation
  });
  for (const cand of siblingCandidates) {
    if (phonesMatch(cand.guardianPhone, student.guardianPhone)) {
      siblingMap.set(cand._id.toString(), {
        _id: cand._id,
        guardianRelation: cand.guardianRelation
      });
    }
  }

  const customPwd = params.customPassword?.trim();
  const rawTempPassword = customPwd || `KSPX-${crypto.randomBytes(5).toString('base64url')}`;
  const mustChangePassword = !customPwd;
  const passwordHash = await argon2.hash(rawTempPassword, { type: argon2.argon2id });
  const encryptedPassword = encryptCredentialSecret(rawTempPassword);
  const isReset = Boolean(existingParent);

  const provisioned = await runInTransaction(async (session) => {
    let targetUserId = existingParent?._id;
    let loginId = existingParent?.loginId;

    if (targetUserId) {
      if (!loginId) {
        loginId = await generateNextParentLoginId(params.instituteId, session);
      }
      await UserModel.updateOne(
        { _id: targetUserId, instituteId: params.instituteId },
        {
          $set: {
            name: student.guardianName,
            loginId,
            phone: normalizedGuardianPhone || student.guardianPhone,
            passwordHash,
            encryptedPassword,
            status: 'ACTIVE',
            mustChangePassword
          }
        },
        session ? { session } : undefined
      );

      await RefreshTokenModel.updateMany(
        { userId: targetUserId, revokedAt: { $exists: false } },
        { $set: { revokedAt: new Date() } },
        session ? { session } : undefined
      );
    } else {
      loginId = await generateNextParentLoginId(params.instituteId, session);
      const [createdParent] = await UserModel.create(
        [
          {
            name: student.guardianName,
            loginId,
            phone: normalizedGuardianPhone || student.guardianPhone,
            passwordHash,
            encryptedPassword,
            role: 'PARENT',
            instituteId: params.instituteId,
            status: 'ACTIVE',
            mustChangePassword
          }
        ],
        session ? { session } : undefined
      );
      if (!createdParent) {
        throw new Error('Failed to create parent user account');
      }
      targetUserId = createdParent._id;
    }

    const verifiedAt = new Date();
    for (const sibling of siblingMap.values()) {
      await GuardianLinkModel.findOneAndUpdate(
        {
          instituteId: params.instituteId,
          parentUserId: targetUserId,
          studentId: sibling._id
        },
        {
          $set: {
            relationship: sibling.guardianRelation?.trim() || 'Guardian',
            verifiedAt,
            status: 'ACTIVE'
          }
        },
        { upsert: true, session: session ?? undefined }
      );
    }

    const linkedChildrenCount = await GuardianLinkModel.countDocuments({
      instituteId: params.instituteId,
      parentUserId: targetUserId,
      status: 'ACTIVE'
    }).session(session ?? null);

    await recordAuditLog({
      instituteId: params.instituteId,
      branchId: student.branchId.toString(),
      actorUserId: params.actorUserId,
      actorRole: 'OWNER',
      action: isReset ? 'PARENT_CREDENTIALS_RESET' : 'PARENT_CREDENTIALS_ISSUED',
      targetType: 'Student',
      targetId: student._id.toString(),
      metadata: {
        parentUserId: targetUserId.toString(),
        loginId,
        linkedChildrenCount,
        sendVia: params.sendVia ?? 'NONE'
      },
      session
    });

    return {
      parentUserId: targetUserId.toString(),
      loginId,
      linkedChildrenCount
    };
  });

  const channel = params.sendVia ?? 'NONE';
  const deliveryStatus = await dispatchCredentialNotice({
    instituteId: params.instituteId,
    branchId: student.branchId,
    studentId: student._id,
    recipientType: 'GUARDIAN',
    recipientName: student.guardianName,
    recipientContact: student.guardianPhone,
    templateKey: 'PARENT_CREDENTIALS',
    notificationOptOut: student.notificationOptOut,
    sendVia: channel,
    variables: {
      guardianName: student.guardianName,
      studentName: student.fullName,
      loginId: provisioned.loginId,
      temporaryPassword: rawTempPassword
    }
  });

  return {
    studentId: student._id.toString(),
    parentUserId: provisioned.parentUserId,
    linkedChildrenCount: provisioned.linkedChildrenCount,
    isReset,
    temporaryCredentialNotice: {
      loginId: provisioned.loginId,
      temporaryPassword: rawTempPassword,
      mustChangePassword,
      deliveryChannel: channel,
      deliveryStatus
    }
  };
}