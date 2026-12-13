import mongoose from 'mongoose';
import { assertInstituteBranch } from '../../middleware/authorize.js';
import { BranchModel } from '../../models/Branch.js';
import { ClassBatchModel } from '../../models/ClassBatch.js';
import { InstallmentModel } from '../../models/Installment.js';
import { PaymentModel } from '../../models/Payment.js';
import { StudentModel } from '../../models/Student.js';
import { StudentFeeModel } from '../../models/StudentFee.js';
import { buildSafeCsv } from '../../utils/csvSafe.js';

export interface AnalyticsQueryInput {
  instituteId: string;
  branchId?: string;
  fromDate?: Date;
  toDate?: Date;
}

export async function getAnalyticsOverview(input: AnalyticsQueryInput) {
  const instituteObjId = new mongoose.Types.ObjectId(input.instituteId);
  const now = new Date();
  const toDate = input.toDate ?? now;
  const fromDate =
    input.fromDate ?? new Date(toDate.getTime() - 29 * 24 * 60 * 60 * 1000);

  let branchObjId: mongoose.Types.ObjectId | null = null;
  if (input.branchId && input.branchId !== 'ALL') {
    const branch = await assertInstituteBranch(input.instituteId, input.branchId);
    branchObjId = branch._id;
  }

  const branchMatch = branchObjId ? { branchId: branchObjId } : {};

  const [
    branches,
    allFees,
    overdueInstAgg,
    periodPayments,
    studentsByBranchBatch,
    batches,
    recentPaymentsRaw
  ] = await Promise.all([
    BranchModel.find({
      instituteId: instituteObjId,
      ...(branchObjId ? { _id: branchObjId } : {})
    })
      .sort({ name: 1 })
      .lean(),
    StudentFeeModel.find({
      instituteId: instituteObjId,
      ...branchMatch,
      status: { $ne: 'CANCELLED' }
    })
      .select('_id branchId totalAmountPaise paidAmountPaise paymentMode dueDate status')
      .lean(),
    InstallmentModel.aggregate<{
      _id: mongoose.Types.ObjectId;
      studentFeeId: mongoose.Types.ObjectId;
      branchId: mongoose.Types.ObjectId;
      overduePaise: number;
    }>([
      {
        $match: {
          instituteId: instituteObjId,
          ...branchMatch,
          status: { $in: ['PENDING', 'PARTIAL'] },
          dueDate: { $lt: now }
        }
      },
      {
        $group: {
          _id: '$studentFeeId',
          studentFeeId: { $first: '$studentFeeId' },
          branchId: { $first: '$branchId' },
          overduePaise: { $sum: { $subtract: ['$amountPaise', '$paidPaise'] } }
        }
      }
    ]),
    PaymentModel.find({
      instituteId: instituteObjId,
      ...branchMatch,
      paidAt: { $gte: fromDate, $lte: toDate }
    })
      .sort({ paidAt: 1 })
      .lean(),
    StudentModel.aggregate<{
      _id: { branchId: mongoose.Types.ObjectId; classBatchId: mongoose.Types.ObjectId | null };
      count: number;
    }>([
      {
        $match: {
          instituteId: instituteObjId,
          ...branchMatch,
          enrollmentStatus: 'ACTIVE'
        }
      },
      {
        $group: {
          _id: { branchId: '$branchId', classBatchId: '$classBatchId' },
          count: { $sum: 1 }
        }
      }
    ]),
    ClassBatchModel.find({ instituteId: instituteObjId, ...branchMatch })
      .select('_id name branchId')
      .lean(),
    PaymentModel.find({
      instituteId: instituteObjId,
      ...branchMatch,
      paidAt: { $gte: fromDate, $lte: toDate }
    })
      .sort({ paidAt: -1, createdAt: -1 })
      .limit(10)
      .populate<{ studentId: { _id: mongoose.Types.ObjectId; fullName: string; studentCode: string } }>(
        'studentId',
        'fullName studentCode'
      )
      .populate<{ branchId: { _id: mongoose.Types.ObjectId; name: string } }>('branchId', 'name')
      .lean()
  ]);

  const overdueByFeeId = new Map(
    overdueInstAgg.map((row) => [row.studentFeeId.toString(), row.overduePaise])
  );

  let expectedPaise = 0;
  let totalPaidAllTimePaise = 0;
  let overduePaise = 0;

  const distribution = { paid: 0, partial: 0, pending: 0, overdue: 0 };
  const branchExpected = new Map<string, number>();
  const branchPaidAllTime = new Map<string, number>();
  const branchOverdue = new Map<string, number>();

  for (const fee of allFees) {
    const bKey = fee.branchId.toString();
    expectedPaise += fee.totalAmountPaise;
    totalPaidAllTimePaise += fee.paidAmountPaise;
    branchExpected.set(bKey, (branchExpected.get(bKey) ?? 0) + fee.totalAmountPaise);
    branchPaidAllTime.set(bKey, (branchPaidAllTime.get(bKey) ?? 0) + fee.paidAmountPaise);

    let feeOverdue = 0;
    if (fee.paymentMode === 'INSTALLMENT') {
      feeOverdue = overdueByFeeId.get(fee._id.toString()) ?? 0;
    } else if (
      fee.dueDate &&
      fee.paidAmountPaise < fee.totalAmountPaise &&
      fee.dueDate.getTime() < now.getTime()
    ) {
      feeOverdue = fee.totalAmountPaise - fee.paidAmountPaise;
    }

    overduePaise += feeOverdue;
    branchOverdue.set(bKey, (branchOverdue.get(bKey) ?? 0) + feeOverdue);

    if (fee.paidAmountPaise >= fee.totalAmountPaise) {
      distribution.paid += 1;
    } else if (feeOverdue > 0) {
      distribution.overdue += 1;
    } else if (fee.paidAmountPaise > 0) {
      distribution.partial += 1;
    } else {
      distribution.pending += 1;
    }
  }

  let collectedPaise = 0;
  const branchCollected = new Map<string, number>();
  const trendMap = new Map<string, { collectedPaise: number; count: number }>();

  for (const p of periodPayments) {
    const signed = p.entryType === 'PAYMENT' ? p.amountPaise : -p.amountPaise;
    collectedPaise += signed;
    const bKey = p.branchId.toString();
    branchCollected.set(bKey, (branchCollected.get(bKey) ?? 0) + signed);

    const dayKey = p.paidAt.toISOString().slice(0, 10);
    const curr = trendMap.get(dayKey) ?? { collectedPaise: 0, count: 0 };
    curr.collectedPaise += signed;
    curr.count += 1;
    trendMap.set(dayKey, curr);
  }

  const branchStudentCount = new Map<string, number>();
  const batchNameMap = new Map(batches.map((b) => [b._id.toString(), b.name]));
  const branchNameMap = new Map(branches.map((b) => [b._id.toString(), b.name]));
  const studentCountsByBatch: Array<{
    classBatchId: string;
    classBatchName: string;
    branchName: string;
    count: number;
  }> = [];

  for (const row of studentsByBranchBatch) {
    const bKey = row._id.branchId.toString();
    branchStudentCount.set(bKey, (branchStudentCount.get(bKey) ?? 0) + row.count);

    const cbId = row._id.classBatchId ? row._id.classBatchId.toString() : 'UNASSIGNED';
    studentCountsByBatch.push({
      classBatchId: cbId,
      classBatchName: cbId === 'UNASSIGNED' ? 'Unassigned Batch' : batchNameMap.get(cbId) ?? 'Batch',
      branchName: branchNameMap.get(bKey) ?? 'Branch',
      count: row.count
    });
  }

  const branchBreakdown = branches.map((b) => {
    const bKey = b._id.toString();
    const bExp = branchExpected.get(bKey) ?? 0;
    const bPaidAll = branchPaidAllTime.get(bKey) ?? 0;
    return {
      branchId: bKey,
      branchName: b.name,
      branchCode: b.code,
      studentCount: branchStudentCount.get(bKey) ?? 0,
      expectedPaise: bExp,
      collectedPaise: Math.max(0, branchCollected.get(bKey) ?? 0),
      outstandingPaise: Math.max(0, bExp - bPaidAll),
      overduePaise: branchOverdue.get(bKey) ?? 0
    };
  });

  const collectionTrend = Array.from(trendMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, val]) => ({
      date,
      collectedPaise: Math.max(0, val.collectedPaise),
      count: val.count
    }));

  return {
    filters: {
      branchId: branchObjId ? branchObjId.toString() : 'ALL',
      fromDate: fromDate.toISOString(),
      toDate: toDate.toISOString()
    },
    totals: {
      expectedPaise,
      collectedPaise: Math.max(0, collectedPaise),
      outstandingPaise: Math.max(0, expectedPaise - totalPaidAllTimePaise),
      overduePaise
    },
    collectionTrend,
    branchBreakdown,
    studentCountsByBatch,
    paymentStatusDistribution: distribution,
    recentTransactions: recentPaymentsRaw.map((p) => ({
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
      reversesPaymentId: p.reversesPaymentId ? p.reversesPaymentId.toString() : null
    }))
  };
}

export async function exportCollectionsCsv(input: AnalyticsQueryInput): Promise<string> {
  const now = new Date();
  const toDate = input.toDate ?? now;
  const fromDate =
    input.fromDate ?? new Date(toDate.getTime() - 29 * 24 * 60 * 60 * 1000);

  const filter: Record<string, unknown> = {
    instituteId: input.instituteId,
    paidAt: { $gte: fromDate, $lte: toDate }
  };

  if (input.branchId && input.branchId !== 'ALL') {
    await assertInstituteBranch(input.instituteId, input.branchId);
    filter.branchId = input.branchId;
  }

  const payments = await PaymentModel.find(filter)
    .sort({ paidAt: -1 })
    .populate<{ studentId: { fullName: string; studentCode: string } }>('studentId', 'fullName studentCode')
    .populate<{ branchId: { name: string } }>('branchId', 'name')
    .lean();

  const headers = [
    'ReceiptNumber',
    'PaidAtUTC',
    'Branch',
    'StudentCode',
    'StudentName',
    'EntryType',
    'Method',
    'AmountINR',
    'Currency',
    'Reference'
  ];

  const rows = payments.map((p) => {
    const signedMajor = (p.entryType === 'PAYMENT' ? p.amountPaise : -p.amountPaise) / 100;
    return [
      p.receiptNumber,
      p.paidAt.toISOString(),
      p.branchId?.name ?? '',
      p.studentId?.studentCode ?? '',
      p.studentId?.fullName ?? '',
      p.entryType,
      p.method,
      signedMajor.toFixed(2),
      p.currency,
      p.referenceNumber ?? ''
    ];
  });

  return buildSafeCsv(headers, rows);
}
