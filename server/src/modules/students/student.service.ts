import mongoose from 'mongoose';
import { runInTransaction } from '../../config/db.js';
import { assertInstituteBranch, assertValidObjectId } from '../../middleware/authorize.js';
import { AppError } from '../../middleware/errorHandler.js';
import { ClassBatchModel } from '../../models/ClassBatch.js';
import type { EnrollmentStatus } from '../../models/enums.js';
import { InstallmentModel } from '../../models/Installment.js';
import { InstituteModel } from '../../models/Institute.js';
import { PaymentModel } from '../../models/Payment.js';
import { StudentModel, type IStudent } from '../../models/Student.js';
import { StudentFeeModel } from '../../models/StudentFee.js';
import { buildPagination, toPaginatedResult } from '../../utils/pagination.js';
import { recordAuditLog } from '../audit/audit.service.js';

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

export async function generateNextStudentCode(
  instituteId: string,
  session?: mongoose.ClientSession | null
): Promise<string> {
  // TODO — product decision required: finalize student-code format/rules (Context.md §14)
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
  return `${prefix}-${String(seq).padStart(4, '0')}`;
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
      : await generateNextStudentCode(input.instituteId, session);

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
  const [fees, installments, payments] = await Promise.all([
    StudentFeeModel.find({ instituteId, studentId: student._id }).sort({ createdAt: -1 }).lean(),
    InstallmentModel.find({ instituteId, studentId: student._id })
      .sort({ sequenceNumber: 1 })
      .lean(),
    PaymentModel.find({ instituteId, studentId: student._id })
      .sort({ paidAt: -1, createdAt: -1 })
      .lean()
  ]);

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
        'TODO — product decision required: branch transfer rules for students with fee balances (Context.md §14)'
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
