import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { runInTransaction } from '../../config/db.js';
import { assertInstituteBranch, assertValidObjectId } from '../../middleware/authorize.js';
import { AppError } from '../../middleware/errorHandler.js';
import { runIdempotent } from '../../middleware/idempotency.js';
import type { PaymentEntryType, PaymentMethod } from '../../models/enums.js';
import { InstallmentModel } from '../../models/Installment.js';
import { InstituteModel } from '../../models/Institute.js';
import { PaymentModel } from '../../models/Payment.js';
import { StudentFeeModel } from '../../models/StudentFee.js';
import { assertPositiveMinorUnits, formatCurrencyFromPaise } from '../../utils/money.js';
import { buildPagination, toPaginatedResult } from '../../utils/pagination.js';
import { recordAuditLog } from '../audit/audit.service.js';

export interface RecordPaymentInput {
  instituteId: string;
  actorUserId: string;
  studentFeeId: string;
  installmentId?: string;
  amountPaise: number;
  method: PaymentMethod;
  referenceNumber?: string;
  paidAt?: Date;
  notes?: string;
  idempotencyKey?: string;
}

function generateReceiptNumber(prefix = 'RCPT'): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const rand = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${datePart}-${rand}`;
}

function deriveFeeStatus(paidAmountPaise: number, totalAmountPaise: number): 'PENDING' | 'PARTIAL' | 'PAID' {
  if (paidAmountPaise <= 0) return 'PENDING';
  if (paidAmountPaise >= totalAmountPaise) return 'PAID';
  return 'PARTIAL';
}

function deriveInstallmentStatus(paidPaise: number, amountPaise: number): 'PENDING' | 'PARTIAL' | 'PAID' {
  if (paidPaise <= 0) return 'PENDING';
  if (paidPaise >= amountPaise) return 'PAID';
  return 'PARTIAL';
}

export async function recordPayment(input: RecordPaymentInput) {
  assertValidObjectId(input.studentFeeId, 'studentFeeId');
  assertPositiveMinorUnits(input.amountPaise, 'amountPaise');

  return runIdempotent({
    instituteId: input.instituteId,
    scope: 'PAYMENT_RECORD',
    idempotencyKey: input.idempotencyKey,
    payload: {
      studentFeeId: input.studentFeeId,
      installmentId: input.installmentId ?? null,
      amountPaise: input.amountPaise,
      method: input.method,
      referenceNumber: input.referenceNumber ?? null
    },
    execute: async () => {
      const payment = await runInTransaction(async (session) => {
        const fee = await StudentFeeModel.findOne({
          _id: input.studentFeeId,
          instituteId: input.instituteId
        }).session(session);

        if (!fee) {
          throw new AppError(404, 'STUDENT_FEE_NOT_FOUND', 'Student fee record not found');
        }
        if (fee.status === 'CANCELLED') {
          throw new AppError(409, 'FEE_CANCELLED', 'Cannot record payment on a cancelled fee');
        }

        const remainingFeePaise = fee.totalAmountPaise - fee.paidAmountPaise;
        if (input.amountPaise > remainingFeePaise) {
          throw new AppError(
            409,
            'OVERPAYMENT_NOT_ALLOWED',
            `Payment of ${input.amountPaise} paise exceeds remaining balance of ${remainingFeePaise} paise`
          );
        }

        const allocations: Array<{ installmentId: mongoose.Types.ObjectId; amountPaise: number }> = [];

        if (fee.paymentMode === 'INSTALLMENT') {
          if (input.installmentId) {
            assertValidObjectId(input.installmentId, 'installmentId');
            const inst = await InstallmentModel.findOne({
              _id: input.installmentId,
              studentFeeId: fee._id,
              instituteId: input.instituteId
            }).session(session);

            if (!inst) {
              throw new AppError(
                404,
                'INSTALLMENT_NOT_FOUND',
                'Installment not found for this fee'
              );
            }

            const instRemaining = inst.amountPaise - inst.paidPaise;
            if (input.amountPaise > instRemaining) {
              throw new AppError(
                409,
                'INSTALLMENT_OVERPAYMENT',
                `Payment exceeds remaining installment balance (${instRemaining} paise)`
              );
            }

            inst.paidPaise += input.amountPaise;
            inst.status = deriveInstallmentStatus(inst.paidPaise, inst.amountPaise);
            await inst.save({ session: session ?? undefined });
            allocations.push({ installmentId: inst._id, amountPaise: input.amountPaise });
          } else {
            // Auto-allocate chronologically across unpaid/partial installments
            const installments = await InstallmentModel.find({
              studentFeeId: fee._id,
              instituteId: input.instituteId,
              status: { $in: ['PENDING', 'PARTIAL'] }
            })
              .sort({ sequenceNumber: 1 })
              .session(session);

            let remainingToAllocate = input.amountPaise;
            for (const inst of installments) {
              if (remainingToAllocate <= 0) break;
              const instRemaining = inst.amountPaise - inst.paidPaise;
              if (instRemaining <= 0) continue;

              const applied = Math.min(remainingToAllocate, instRemaining);
              inst.paidPaise += applied;
              inst.status = deriveInstallmentStatus(inst.paidPaise, inst.amountPaise);
              await inst.save({ session: session ?? undefined });
              allocations.push({ installmentId: inst._id, amountPaise: applied });
              remainingToAllocate -= applied;
            }

            if (remainingToAllocate > 0) {
              throw new AppError(
                409,
                'OVERPAYMENT_NOT_ALLOWED',
                'Insufficient remaining installment balance for payment amount'
              );
            }
          }
        }

        fee.paidAmountPaise += input.amountPaise;
        fee.status = deriveFeeStatus(fee.paidAmountPaise, fee.totalAmountPaise);
        await fee.save({ session: session ?? undefined });

        const receiptNumber = generateReceiptNumber('RCPT');
        const [created] = await PaymentModel.create(
          [
            {
              instituteId: fee.instituteId,
              branchId: fee.branchId,
              studentId: fee.studentId,
              studentFeeId: fee._id,
              installmentId: input.installmentId
                ? new mongoose.Types.ObjectId(input.installmentId)
                : allocations.length === 1
                  ? allocations[0]!.installmentId
                  : null,
              allocations,
              entryType: 'PAYMENT',
              amountPaise: input.amountPaise,
              currency: fee.currency,
              method: input.method,
              referenceNumber: input.referenceNumber?.trim(),
              receiptNumber,
              paidAt: input.paidAt ?? new Date(),
              recordedByUserId: input.actorUserId,
              notes: input.notes?.trim()
            }
          ],
          session ? { session } : undefined
        );

        if (!created) {
          throw new Error('Failed to create payment ledger entry');
        }

        await recordAuditLog({
          instituteId: input.instituteId,
          branchId: fee.branchId.toString(),
          actorUserId: input.actorUserId,
          actorRole: 'OWNER',
          action: 'PAYMENT_RECORDED',
          targetType: 'Payment',
          targetId: created._id.toString(),
          metadata: {
            studentId: fee.studentId.toString(),
            studentFeeId: fee._id.toString(),
            amountPaise: created.amountPaise,
            method: created.method,
            receiptNumber: created.receiptNumber
          },
          session
        });

        return {
          id: created._id.toString(),
          studentId: created.studentId.toString(),
          studentFeeId: created.studentFeeId.toString(),
          installmentId: created.installmentId ? created.installmentId.toString() : null,
          branchId: created.branchId.toString(),
          entryType: created.entryType,
          amountPaise: created.amountPaise,
          currency: created.currency,
          method: created.method,
          referenceNumber: created.referenceNumber,
          receiptNumber: created.receiptNumber,
          paidAt: created.paidAt.toISOString(),
          notes: created.notes,
          updatedFee: {
            paidAmountPaise: fee.paidAmountPaise,
            outstandingPaise: Math.max(0, fee.totalAmountPaise - fee.paidAmountPaise),
            status: fee.status
          }
        };
      });

      return { statusCode: 201, body: { success: true, data: payment } };
    }
  });
}

/**
 * Creates an append-only REVERSAL entry linked to the original PAYMENT.
 * Completed payment records are never modified or deleted.
 */
export async function reversePayment(params: {
  instituteId: string;
  actorUserId: string;
  paymentId: string;
  reason: string;
}) {
  assertValidObjectId(params.paymentId, 'paymentId');

  return runInTransaction(async (session) => {
    const orig = await PaymentModel.findOne({
      _id: params.paymentId,
      instituteId: params.instituteId
    }).session(session);

    if (!orig) {
      throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment record not found');
    }
    if (orig.entryType !== 'PAYMENT') {
      throw new AppError(409, 'CANNOT_REVERSE_REVERSAL', 'Reversal entries cannot be reversed');
    }

    const alreadyReversed = await PaymentModel.exists({
      reversesPaymentId: orig._id
    }).session(session);
    if (alreadyReversed) {
      throw new AppError(409, 'PAYMENT_ALREADY_REVERSED', 'This payment has already been reversed');
    }

    const fee = await StudentFeeModel.findOne({
      _id: orig.studentFeeId,
      instituteId: params.instituteId
    }).session(session);
    if (!fee) {
      throw new AppError(404, 'STUDENT_FEE_NOT_FOUND', 'Associated student fee not found');
    }

    if (fee.paymentMode === 'INSTALLMENT') {
      if (orig.allocations && orig.allocations.length > 0) {
        for (const alloc of orig.allocations) {
          const inst = await InstallmentModel.findById(alloc.installmentId).session(session);
          if (inst) {
            inst.paidPaise = Math.max(0, inst.paidPaise - alloc.amountPaise);
            inst.status = deriveInstallmentStatus(inst.paidPaise, inst.amountPaise);
            await inst.save({ session: session ?? undefined });
          }
        }
      } else if (orig.installmentId) {
        const inst = await InstallmentModel.findById(orig.installmentId).session(session);
        if (inst) {
          inst.paidPaise = Math.max(0, inst.paidPaise - orig.amountPaise);
          inst.status = deriveInstallmentStatus(inst.paidPaise, inst.amountPaise);
          await inst.save({ session: session ?? undefined });
        }
      }
    }

    fee.paidAmountPaise = Math.max(0, fee.paidAmountPaise - orig.amountPaise);
    fee.status = deriveFeeStatus(fee.paidAmountPaise, fee.totalAmountPaise);
    await fee.save({ session: session ?? undefined });

    const [reversal] = await PaymentModel.create(
      [
        {
          instituteId: orig.instituteId,
          branchId: orig.branchId,
          studentId: orig.studentId,
          studentFeeId: orig.studentFeeId,
          installmentId: orig.installmentId ?? null,
          entryType: 'REVERSAL',
          amountPaise: orig.amountPaise,
          currency: orig.currency,
          method: orig.method,
          referenceNumber: orig.referenceNumber,
          receiptNumber: generateReceiptNumber('REV'),
          paidAt: new Date(),
          recordedByUserId: params.actorUserId,
          reversesPaymentId: orig._id,
          notes: params.reason.trim()
        }
      ],
      session ? { session } : undefined
    );

    if (!reversal) {
      throw new Error('Failed to create reversal ledger entry');
    }

    await recordAuditLog({
      instituteId: params.instituteId,
      branchId: orig.branchId.toString(),
      actorUserId: params.actorUserId,
      actorRole: 'OWNER',
      action: 'PAYMENT_REVERSED',
      targetType: 'Payment',
      targetId: reversal._id.toString(),
      metadata: {
        reversedPaymentId: orig._id.toString(),
        amountPaise: orig.amountPaise,
        reason: params.reason.trim()
      },
      session
    });

    return {
      reversalId: reversal._id.toString(),
      reversesPaymentId: orig._id.toString(),
      receiptNumber: reversal.receiptNumber,
      amountPaise: reversal.amountPaise,
      updatedFee: {
        paidAmountPaise: fee.paidAmountPaise,
        outstandingPaise: Math.max(0, fee.totalAmountPaise - fee.paidAmountPaise),
        status: fee.status
      }
    };
  });
}

export async function listPayments(params: {
  instituteId: string;
  branchId?: string;
  studentId?: string;
  entryType?: PaymentEntryType | 'ALL';
  method?: PaymentMethod | 'ALL';
  fromDate?: Date;
  toDate?: Date;
  page?: number;
  limit?: number;
}) {
  const filter: Record<string, unknown> = { instituteId: params.instituteId };
  if (params.branchId && params.branchId !== 'ALL') {
    await assertInstituteBranch(params.instituteId, params.branchId);
    filter.branchId = params.branchId;
  }
  if (params.studentId) {
    assertValidObjectId(params.studentId, 'studentId');
    filter.studentId = params.studentId;
  }
  if (params.entryType && params.entryType !== 'ALL') {
    filter.entryType = params.entryType;
  }
  if (params.method && params.method !== 'ALL') {
    filter.method = params.method;
  }
  if (params.fromDate || params.toDate) {
    const dateRange: Record<string, Date> = {};
    if (params.fromDate) dateRange.$gte = params.fromDate;
    if (params.toDate) dateRange.$lte = params.toDate;
    filter.paidAt = dateRange;
  }

  const { page, limit, skip } = buildPagination(params.page, params.limit);
  const [payments, total] = await Promise.all([
    PaymentModel.find(filter)
      .sort({ paidAt: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate<{ studentId: { _id: mongoose.Types.ObjectId; fullName: string; studentCode: string } }>(
        'studentId',
        'fullName studentCode'
      )
      .populate<{ branchId: { _id: mongoose.Types.ObjectId; name: string } }>('branchId', 'name')
      .lean(),
    PaymentModel.countDocuments(filter)
  ]);

  const paymentIds = payments.map((p) => p._id);
  const reversals = await PaymentModel.find({
    instituteId: params.instituteId,
    reversesPaymentId: { $in: paymentIds }
  })
    .select('reversesPaymentId')
    .lean();
  const reversedSet = new Set(reversals.map((r) => r.reversesPaymentId!.toString()));

  const items = payments.map((p) => ({
    id: p._id.toString(),
    studentId: p.studentId?._id ? p.studentId._id.toString() : String(p.studentId),
    studentName: p.studentId?.fullName ?? 'Student',
    studentCode: p.studentId?.studentCode ?? '',
    studentFeeId: p.studentFeeId.toString(),
    installmentId: p.installmentId ? p.installmentId.toString() : null,
    branchId: p.branchId?._id ? p.branchId._id.toString() : String(p.branchId),
    branchName: p.branchId?.name ?? '',
    entryType: p.entryType,
    amountPaise: p.amountPaise,
    currency: p.currency,
    method: p.method,
    referenceNumber: p.referenceNumber,
    receiptNumber: p.receiptNumber,
    paidAt: p.paidAt.toISOString(),
    notes: p.notes,
    reversesPaymentId: p.reversesPaymentId ? p.reversesPaymentId.toString() : null,
    isReversed: reversedSet.has(p._id.toString())
  }));

  return toPaginatedResult(items, total, page, limit);
}

export async function getPaymentReceipt(instituteId: string, paymentId: string) {
  assertValidObjectId(paymentId, 'paymentId');
  const payment = await PaymentModel.findOne({ _id: paymentId, instituteId })
    .populate<{ studentId: { _id: mongoose.Types.ObjectId; fullName: string; studentCode: string; guardianName: string } }>(
      'studentId',
      'fullName studentCode guardianName'
    )
    .populate<{ branchId: { _id: mongoose.Types.ObjectId; name: string; address: string } }>(
      'branchId',
      'name address'
    )
    .populate<{ studentFeeId: { _id: mongoose.Types.ObjectId; title: string; totalAmountPaise: number; paidAmountPaise: number } }>(
      'studentFeeId',
      'title totalAmountPaise paidAmountPaise'
    )
    .lean();

  if (!payment) {
    throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment receipt not found');
  }

  const institute = await InstituteModel.findById(instituteId)
    .select('name address contactPhone')
    .lean();

  return {
    receiptNumber: payment.receiptNumber,
    entryType: payment.entryType,
    paidAt: payment.paidAt.toISOString(),
    amountPaise: payment.amountPaise,
    formattedAmount: formatCurrencyFromPaise(payment.amountPaise, payment.currency),
    currency: payment.currency,
    method: payment.method,
    referenceNumber: payment.referenceNumber,
    institute: {
      name: institute?.name ?? 'Keyspex Tutorials',
      address: institute?.address,
      phone: institute?.contactPhone
    },
    branch: {
      name: payment.branchId?.name ?? '',
      address: payment.branchId?.address ?? ''
    },
    student: {
      fullName: payment.studentId?.fullName ?? '',
      studentCode: payment.studentId?.studentCode ?? '',
      guardianName: payment.studentId?.guardianName ?? ''
    },
    fee: {
      title: payment.studentFeeId?.title ?? '',
      totalAmountPaise: payment.studentFeeId?.totalAmountPaise ?? 0,
      paidAmountPaise: payment.studentFeeId?.paidAmountPaise ?? 0,
      outstandingPaise: Math.max(
        0,
        (payment.studentFeeId?.totalAmountPaise ?? 0) -
          (payment.studentFeeId?.paidAmountPaise ?? 0)
      )
    },
    // TODO — product decision required: formal tax/receipt formatting & retention rules (Context.md §14)
    acknowledgementNote: 'Payment acknowledgement record (non-tax receipt)'
  };
}
