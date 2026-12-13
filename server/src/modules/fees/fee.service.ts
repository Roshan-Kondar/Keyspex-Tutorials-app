import type mongoose from 'mongoose';
import { runInTransaction } from '../../config/db.js';
import { assertInstituteBranch, assertValidObjectId } from '../../middleware/authorize.js';
import { AppError } from '../../middleware/errorHandler.js';
import { ClassBatchModel } from '../../models/ClassBatch.js';
import type { AccountStatus, FeeMode, FeeSourceType } from '../../models/enums.js';
import { FeePlanModel } from '../../models/FeePlan.js';
import { InstallmentModel } from '../../models/Installment.js';
import { InstituteModel } from '../../models/Institute.js';
import { StudentModel } from '../../models/Student.js';
import { StudentFeeModel } from '../../models/StudentFee.js';
import { assertPositiveMinorUnits, sumMinorUnits } from '../../utils/money.js';
import { buildPagination, toPaginatedResult } from '../../utils/pagination.js';
import { recordAuditLog } from '../audit/audit.service.js';

export interface CreateFeePlanInput {
  instituteId: string;
  actorUserId: string;
  branchId?: string | null;
  classBatchId?: string | null;
  name: string;
  description?: string;
  amountPaise: number;
  defaultMode: FeeMode;
}

export interface AssignStudentFeeInput {
  instituteId: string;
  actorUserId: string;
  studentId: string;
  sourceType: FeeSourceType;
  feePlanId?: string;
  title?: string;
  totalAmountPaise?: number;
  paymentMode: FeeMode;
  dueDate?: Date;
  installments?: Array<{
    label: string;
    dueDate: Date;
    amountPaise: number;
  }>;
  notes?: string;
}

export async function listFeePlans(params: {
  instituteId: string;
  branchId?: string;
  status?: AccountStatus | 'ALL';
}) {
  const filter: Record<string, unknown> = { instituteId: params.instituteId };
  if (params.branchId && params.branchId !== 'ALL') {
    await assertInstituteBranch(params.instituteId, params.branchId);
    filter.$or = [{ branchId: params.branchId }, { branchId: null }];
  }
  if (params.status && params.status !== 'ALL') {
    filter.status = params.status;
  }

  const plans = await FeePlanModel.find(filter)
    .sort({ createdAt: -1 })
    .populate<{ branchId: { _id: mongoose.Types.ObjectId; name: string } | null }>('branchId', 'name')
    .populate<{ classBatchId: { _id: mongoose.Types.ObjectId; name: string } | null }>(
      'classBatchId',
      'name'
    )
    .lean();

  return plans.map((p) => ({
    id: p._id.toString(),
    branchId: p.branchId?._id ? p.branchId._id.toString() : null,
    branchName: p.branchId?.name ?? null,
    classBatchId: p.classBatchId?._id ? p.classBatchId._id.toString() : null,
    classBatchName: p.classBatchId?.name ?? null,
    name: p.name,
    description: p.description,
    amountPaise: p.amountPaise,
    currency: p.currency,
    defaultMode: p.defaultMode,
    status: p.status
  }));
}

export async function createFeePlan(input: CreateFeePlanInput) {
  assertPositiveMinorUnits(input.amountPaise, 'amountPaise');

  if (input.branchId) {
    await assertInstituteBranch(input.instituteId, input.branchId, { requireActive: true });
  }
  if (input.classBatchId) {
    assertValidObjectId(input.classBatchId, 'classBatchId');
    const batch = await ClassBatchModel.findOne({
      _id: input.classBatchId,
      instituteId: input.instituteId,
      ...(input.branchId ? { branchId: input.branchId } : {})
    }).lean();
    if (!batch) {
      throw new AppError(404, 'CLASS_BATCH_NOT_FOUND', 'Class/Batch not found');
    }
  }

  const institute = await InstituteModel.findById(input.instituteId).select('currency').lean();
  const currency = institute?.currency ?? 'INR';

  const plan = await FeePlanModel.create({
    instituteId: input.instituteId,
    branchId: input.branchId ?? null,
    classBatchId: input.classBatchId ?? null,
    name: input.name.trim(),
    description: input.description?.trim(),
    amountPaise: input.amountPaise,
    currency,
    defaultMode: input.defaultMode,
    status: 'ACTIVE'
  });

  await recordAuditLog({
    instituteId: input.instituteId,
    branchId: input.branchId ?? null,
    actorUserId: input.actorUserId,
    actorRole: 'OWNER',
    action: 'FEE_PLAN_CREATED',
    targetType: 'FeePlan',
    targetId: plan._id.toString(),
    metadata: { amountPaise: plan.amountPaise, defaultMode: plan.defaultMode }
  });

  return {
    id: plan._id.toString(),
    branchId: plan.branchId ? plan.branchId.toString() : null,
    classBatchId: plan.classBatchId ? plan.classBatchId.toString() : null,
    name: plan.name,
    description: plan.description,
    amountPaise: plan.amountPaise,
    currency: plan.currency,
    defaultMode: plan.defaultMode,
    status: plan.status
  };
}

export async function updateFeePlan(params: {
  instituteId: string;
  actorUserId: string;
  planId: string;
  name?: string;
  description?: string;
  amountPaise?: number;
  defaultMode?: FeeMode;
  status?: AccountStatus;
}) {
  assertValidObjectId(params.planId, 'planId');
  const plan = await FeePlanModel.findOne({ _id: params.planId, instituteId: params.instituteId });
  if (!plan) {
    throw new AppError(404, 'FEE_PLAN_NOT_FOUND', 'Fee plan not found');
  }

  if (params.name !== undefined) plan.name = params.name.trim();
  if (params.description !== undefined) plan.description = params.description.trim();
  if (params.amountPaise !== undefined) {
    assertPositiveMinorUnits(params.amountPaise, 'amountPaise');
    plan.amountPaise = params.amountPaise;
  }
  if (params.defaultMode !== undefined) plan.defaultMode = params.defaultMode;
  if (params.status !== undefined) plan.status = params.status;

  await plan.save();
  await recordAuditLog({
    instituteId: params.instituteId,
    actorUserId: params.actorUserId,
    actorRole: 'OWNER',
    action: 'FEE_PLAN_UPDATED',
    targetType: 'FeePlan',
    targetId: plan._id.toString()
  });

  return {
    id: plan._id.toString(),
    branchId: plan.branchId ? plan.branchId.toString() : null,
    classBatchId: plan.classBatchId ? plan.classBatchId.toString() : null,
    name: plan.name,
    description: plan.description,
    amountPaise: plan.amountPaise,
    currency: plan.currency,
    defaultMode: plan.defaultMode,
    status: plan.status
  };
}

export async function assignStudentFee(input: AssignStudentFeeInput) {
  assertValidObjectId(input.studentId, 'studentId');

  // TODO — product decision required: discounts, late fees, refunds & reversals policy (Context.md §14)
  return runInTransaction(async (session) => {
    const student = await StudentModel.findOne({
      _id: input.studentId,
      instituteId: input.instituteId
    })
      .session(session)
      .lean();

    if (!student) {
      throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found in your institute');
    }

    await assertInstituteBranch(input.instituteId, student.branchId.toString(), {
      requireActive: true,
      session
    });

    const institute = await InstituteModel.findById(input.instituteId)
      .select('currency')
      .session(session)
      .lean();
    const currency = institute?.currency ?? 'INR';

    let resolvedTitle = input.title?.trim() ?? '';
    let resolvedAmountPaise = input.totalAmountPaise ?? 0;
    let resolvedFeePlanId: mongoose.Types.ObjectId | null = null;

    if (input.sourceType === 'STANDARD_PLAN') {
      if (!input.feePlanId) {
        throw new AppError(400, 'FEE_PLAN_REQUIRED', 'feePlanId is required for STANDARD_PLAN');
      }
      assertValidObjectId(input.feePlanId, 'feePlanId');
      const plan = await FeePlanModel.findOne({
        _id: input.feePlanId,
        instituteId: input.instituteId,
        status: 'ACTIVE'
      })
        .session(session)
        .lean();
      if (!plan) {
        throw new AppError(404, 'FEE_PLAN_NOT_FOUND', 'Active fee plan not found');
      }
      if (plan.branchId && plan.branchId.toString() !== student.branchId.toString()) {
        throw new AppError(
          409,
          'FEE_PLAN_BRANCH_MISMATCH',
          'Fee plan belongs to a different branch than the student'
        );
      }
      resolvedFeePlanId = plan._id;
      resolvedTitle = resolvedTitle || plan.name;
      resolvedAmountPaise = plan.amountPaise;
    } else {
      if (!resolvedTitle) {
        throw new AppError(400, 'TITLE_REQUIRED', 'title is required for CUSTOM fee');
      }
      assertPositiveMinorUnits(resolvedAmountPaise, 'totalAmountPaise');
    }

    if (input.paymentMode === 'INSTALLMENT') {
      if (!input.installments || input.installments.length === 0) {
        throw new AppError(
          400,
          'INSTALLMENTS_REQUIRED',
          'At least one installment is required for INSTALLMENT mode'
        );
      }
      const totalInstallmentPaise = sumMinorUnits(
        input.installments.map((inst) => inst.amountPaise)
      );
      if (totalInstallmentPaise !== resolvedAmountPaise) {
        throw new AppError(
          400,
          'INSTALLMENT_SUM_MISMATCH',
          `Sum of installment amounts (${totalInstallmentPaise}) must equal total fee (${resolvedAmountPaise})`
        );
      }
    }

    const [studentFee] = await StudentFeeModel.create(
      [
        {
          instituteId: input.instituteId,
          branchId: student.branchId,
          studentId: student._id,
          feePlanId: resolvedFeePlanId,
          sourceType: input.sourceType,
          title: resolvedTitle,
          currency,
          totalAmountPaise: resolvedAmountPaise,
          paidAmountPaise: 0,
          paymentMode: input.paymentMode,
          dueDate: input.paymentMode === 'FULL' ? input.dueDate : undefined,
          status: 'PENDING',
          createdByUserId: input.actorUserId,
          notes: input.notes?.trim()
        }
      ],
      session ? { session } : undefined
    );

    if (!studentFee) {
      throw new Error('Failed to create student fee');
    }

    let createdInstallments: Array<{
      id: string;
      studentFeeId: string;
      sequenceNumber: number;
      label: string;
      dueDate: string;
      amountPaise: number;
      paidPaise: number;
      remainingPaise: number;
      status: 'PENDING' | 'PARTIAL' | 'PAID' | 'OVERDUE';
    }> = [];

    if (input.paymentMode === 'INSTALLMENT' && input.installments) {
      const docs = input.installments.map((inst, index) => ({
        instituteId: input.instituteId,
        branchId: student.branchId,
        studentId: student._id,
        studentFeeId: studentFee._id,
        sequenceNumber: index + 1,
        label: inst.label.trim(),
        dueDate: inst.dueDate,
        amountPaise: inst.amountPaise,
        paidPaise: 0,
        status: 'PENDING' as const
      }));
      const savedInsts = await InstallmentModel.create(
        docs,
        session ? { session, ordered: true } : undefined
      );
      const now = Date.now();
      createdInstallments = savedInsts.map((inst) => ({
        id: inst._id.toString(),
        studentFeeId: studentFee._id.toString(),
        sequenceNumber: inst.sequenceNumber,
        label: inst.label,
        dueDate: inst.dueDate.toISOString(),
        amountPaise: inst.amountPaise,
        paidPaise: 0,
        remainingPaise: inst.amountPaise,
        status: inst.dueDate.getTime() < now ? ('OVERDUE' as const) : ('PENDING' as const)
      }));
    }

    await recordAuditLog({
      instituteId: input.instituteId,
      branchId: student.branchId.toString(),
      actorUserId: input.actorUserId,
      actorRole: 'OWNER',
      action: 'STUDENT_FEE_ASSIGNED',
      targetType: 'StudentFee',
      targetId: studentFee._id.toString(),
      metadata: {
        studentId: student._id.toString(),
        sourceType: studentFee.sourceType,
        totalAmountPaise: studentFee.totalAmountPaise,
        paymentMode: studentFee.paymentMode
      },
      session
    });

    return {
      id: studentFee._id.toString(),
      studentId: student._id.toString(),
      branchId: student.branchId.toString(),
      feePlanId: resolvedFeePlanId ? resolvedFeePlanId.toString() : null,
      sourceType: studentFee.sourceType,
      title: studentFee.title,
      currency: studentFee.currency,
      totalAmountPaise: studentFee.totalAmountPaise,
      paidAmountPaise: 0,
      outstandingPaise: studentFee.totalAmountPaise,
      overduePaise: 0,
      paymentMode: studentFee.paymentMode,
      dueDate: studentFee.dueDate?.toISOString(),
      installments: createdInstallments,
      createdAt: studentFee.createdAt.toISOString()
    };
  });
}

export async function listStudentFees(params: {
  instituteId: string;
  branchId?: string;
  studentId?: string;
  status?: 'PENDING' | 'PARTIAL' | 'PAID' | 'OVERDUE' | 'ALL';
  page?: number;
  limit?: number;
}) {
  const filter: Record<string, unknown> = {
    instituteId: params.instituteId,
    status: { $ne: 'CANCELLED' }
  };

  if (params.branchId && params.branchId !== 'ALL') {
    await assertInstituteBranch(params.instituteId, params.branchId);
    filter.branchId = params.branchId;
  }
  if (params.studentId) {
    assertValidObjectId(params.studentId, 'studentId');
    filter.studentId = params.studentId;
  }

  const now = new Date();
  if (params.status && params.status !== 'ALL') {
    if (params.status === 'OVERDUE') {
      const overdueFeeIdsFromInst = await InstallmentModel.distinct('studentFeeId', {
        instituteId: params.instituteId,
        status: { $in: ['PENDING', 'PARTIAL'] },
        dueDate: { $lt: now }
      });
      filter.$or = [
        { _id: { $in: overdueFeeIdsFromInst } },
        {
          paymentMode: 'FULL',
          status: { $in: ['PENDING', 'PARTIAL'] },
          dueDate: { $lt: now }
        }
      ];
    } else {
      filter.status = params.status;
    }
  }

  const { page, limit, skip } = buildPagination(params.page, params.limit);
  const [fees, total] = await Promise.all([
    StudentFeeModel.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate<{ studentId: { _id: mongoose.Types.ObjectId; fullName: string; studentCode: string; phone: string; guardianName: string; guardianPhone: string } }>(
        'studentId',
        'fullName studentCode phone guardianName guardianPhone'
      )
      .populate<{ branchId: { _id: mongoose.Types.ObjectId; name: string } }>('branchId', 'name')
      .lean(),
    StudentFeeModel.countDocuments(filter)
  ]);

  const feeIds = fees.map((f) => f._id);
  const installments = await InstallmentModel.find({
    instituteId: params.instituteId,
    studentFeeId: { $in: feeIds }
  })
    .sort({ sequenceNumber: 1 })
    .lean();

  const instMap = new Map<string, typeof installments>();
  for (const inst of installments) {
    const key = inst.studentFeeId.toString();
    const list = instMap.get(key) ?? [];
    list.push(inst);
    instMap.set(key, list);
  }

  const items = fees.map((f) => {
    const feeInsts = instMap.get(f._id.toString()) ?? [];
    let overduePaise = 0;
    if (f.paymentMode === 'INSTALLMENT') {
      for (const inst of feeInsts) {
        if (inst.paidPaise < inst.amountPaise && inst.dueDate.getTime() < now.getTime()) {
          overduePaise += inst.amountPaise - inst.paidPaise;
        }
      }
    } else if (
      f.dueDate &&
      f.paidAmountPaise < f.totalAmountPaise &&
      f.dueDate.getTime() < now.getTime()
    ) {
      overduePaise = f.totalAmountPaise - f.paidAmountPaise;
    }

    return {
      id: f._id.toString(),
      studentId: f.studentId?._id ? f.studentId._id.toString() : String(f.studentId),
      studentName: f.studentId?.fullName,
      studentCode: f.studentId?.studentCode,
      branchId: f.branchId?._id ? f.branchId._id.toString() : String(f.branchId),
      branchName: f.branchId?.name,
      feePlanId: f.feePlanId ? f.feePlanId.toString() : null,
      sourceType: f.sourceType,
      title: f.title,
      currency: f.currency,
      totalAmountPaise: f.totalAmountPaise,
      paidAmountPaise: f.paidAmountPaise,
      outstandingPaise: Math.max(0, f.totalAmountPaise - f.paidAmountPaise),
      overduePaise,
      paymentMode: f.paymentMode,
      status: overduePaise > 0 ? ('OVERDUE' as const) : f.status,
      dueDate: f.dueDate?.toISOString(),
      createdAt: f.createdAt.toISOString(),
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

  return toPaginatedResult(items, total, page, limit);
}
