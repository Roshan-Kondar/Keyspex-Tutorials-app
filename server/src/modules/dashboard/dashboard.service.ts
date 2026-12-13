import mongoose from 'mongoose';
import { assertInstituteBranch } from '../../middleware/authorize.js';
import { AuditLogModel } from '../../models/AuditLog.js';
import { BranchModel } from '../../models/Branch.js';
import { InstallmentModel } from '../../models/Installment.js';
import { PaymentModel } from '../../models/Payment.js';
import { StudentModel } from '../../models/Student.js';
import { StudentFeeModel } from '../../models/StudentFee.js';
import { TeacherProfileModel } from '../../models/TeacherProfile.js';

export interface DashboardFilterInput {
  instituteId: string;
  branchId?: string;
  fromDate?: Date;
  toDate?: Date;
}

function summarizeAuditAction(action: string, targetType: string): string {
  return `${action.replace(/_/g, ' ').toLowerCase()} (${targetType})`;
}

export async function getOwnerDashboardOverview(input: DashboardFilterInput) {
  const instituteObjId = new mongoose.Types.ObjectId(input.instituteId);
  const now = new Date();
  const toDate = input.toDate ?? now;
  const fromDate =
    input.fromDate ?? new Date(toDate.getTime() - 29 * 24 * 60 * 60 * 1000);

  let branchName = 'All Branches';
  let branchObjId: mongoose.Types.ObjectId | null = null;
  if (input.branchId && input.branchId !== 'ALL') {
    const branch = await assertInstituteBranch(input.instituteId, input.branchId);
    branchName = branch.name;
    branchObjId = branch._id;
  }

  const branchMatch = branchObjId ? { branchId: branchObjId } : {};

  const [
    totalActiveStudents,
    totalTeachers,
    totalActiveBranches,
    feeTotalsAgg,
    periodCollectionsAgg,
    overdueInstallmentsAgg,
    overdueFullFeesAgg,
    recentPaymentsRaw,
    upcomingInstallmentsRaw,
    upcomingFullFeesRaw,
    recentAuditRaw
  ] = await Promise.all([
    StudentModel.countDocuments({
      instituteId: instituteObjId,
      ...branchMatch,
      enrollmentStatus: 'ACTIVE'
    }),
    TeacherProfileModel.countDocuments({
      instituteId: instituteObjId,
      ...(branchObjId ? { branchIds: branchObjId } : {}),
      status: 'ACTIVE'
    }),
    branchObjId
      ? BranchModel.countDocuments({ _id: branchObjId, instituteId: instituteObjId, status: 'ACTIVE' })
      : BranchModel.countDocuments({ instituteId: instituteObjId, status: 'ACTIVE' }),
    StudentFeeModel.aggregate<{ expectedPaise: number; paidPaise: number }>([
      {
        $match: {
          instituteId: instituteObjId,
          ...branchMatch,
          status: { $ne: 'CANCELLED' }
        }
      },
      {
        $group: {
          _id: null,
          expectedPaise: { $sum: '$totalAmountPaise' },
          paidPaise: { $sum: '$paidAmountPaise' }
        }
      }
    ]),
    PaymentModel.aggregate<{ collectedPaise: number }>([
      {
        $match: {
          instituteId: instituteObjId,
          ...branchMatch,
          paidAt: { $gte: fromDate, $lte: toDate }
        }
      },
      {
        $group: {
          _id: null,
          collectedPaise: {
            $sum: {
              $cond: [
                { $eq: ['$entryType', 'PAYMENT'] },
                '$amountPaise',
                { $multiply: ['$amountPaise', -1] }
              ]
            }
          }
        }
      }
    ]),
    InstallmentModel.aggregate<{ overduePaise: number }>([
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
          _id: null,
          overduePaise: { $sum: { $subtract: ['$amountPaise', '$paidPaise'] } }
        }
      }
    ]),
    StudentFeeModel.aggregate<{ overduePaise: number }>([
      {
        $match: {
          instituteId: instituteObjId,
          ...branchMatch,
          paymentMode: 'FULL',
          status: { $in: ['PENDING', 'PARTIAL'] },
          dueDate: { $lt: now }
        }
      },
      {
        $group: {
          _id: null,
          overduePaise: { $sum: { $subtract: ['$totalAmountPaise', '$paidAmountPaise'] } }
        }
      }
    ]),
    PaymentModel.find({ instituteId: instituteObjId, ...branchMatch })
      .sort({ paidAt: -1, createdAt: -1 })
      .limit(5)
      .populate<{ studentId: { _id: mongoose.Types.ObjectId; fullName: string; studentCode: string } }>(
        'studentId',
        'fullName studentCode'
      )
      .populate<{ branchId: { _id: mongoose.Types.ObjectId; name: string } }>('branchId', 'name')
      .lean(),
    InstallmentModel.find({
      instituteId: instituteObjId,
      ...branchMatch,
      status: { $in: ['PENDING', 'PARTIAL'] }
    })
      .sort({ dueDate: 1 })
      .limit(8)
      .populate<{ studentId: { _id: mongoose.Types.ObjectId; fullName: string; studentCode: string } }>(
        'studentId',
        'fullName studentCode'
      )
      .populate<{ branchId: { _id: mongoose.Types.ObjectId; name: string } }>('branchId', 'name')
      .populate<{ studentFeeId: { _id: mongoose.Types.ObjectId; title: string } }>(
        'studentFeeId',
        'title'
      )
      .lean(),
    StudentFeeModel.find({
      instituteId: instituteObjId,
      ...branchMatch,
      paymentMode: 'FULL',
      status: { $in: ['PENDING', 'PARTIAL'] },
      dueDate: { $exists: true }
    })
      .sort({ dueDate: 1 })
      .limit(8)
      .populate<{ studentId: { _id: mongoose.Types.ObjectId; fullName: string; studentCode: string } }>(
        'studentId',
        'fullName studentCode'
      )
      .populate<{ branchId: { _id: mongoose.Types.ObjectId; name: string } }>('branchId', 'name')
      .lean(),
    AuditLogModel.find({
      instituteId: instituteObjId,
      ...(branchObjId ? { $or: [{ branchId: branchObjId }, { branchId: null }] } : {})
    })
      .sort({ createdAt: -1 })
      .limit(8)
      .lean()
  ]);

  const totalExpectedPaise = feeTotalsAgg[0]?.expectedPaise ?? 0;
  const totalPaidPaise = feeTotalsAgg[0]?.paidPaise ?? 0;
  const outstandingBalancePaise = Math.max(0, totalExpectedPaise - totalPaidPaise);
  const feesCollectedInPeriodPaise = Math.max(0, periodCollectionsAgg[0]?.collectedPaise ?? 0);
  const overdueBalancePaise =
    (overdueInstallmentsAgg[0]?.overduePaise ?? 0) +
    (overdueFullFeesAgg[0]?.overduePaise ?? 0);

  const upcomingDues = [
    ...upcomingInstallmentsRaw.map((inst) => ({
      installmentId: inst._id.toString(),
      studentFeeId:
        inst.studentFeeId && '_id' in inst.studentFeeId
          ? inst.studentFeeId._id.toString()
          : String(inst.studentFeeId),
      studentId:
        inst.studentId && '_id' in inst.studentId
          ? inst.studentId._id.toString()
          : String(inst.studentId),
      studentName: inst.studentId?.fullName ?? 'Student',
      studentCode: inst.studentId?.studentCode ?? '',
      branchName: inst.branchId?.name ?? '',
      title: `${inst.studentFeeId?.title ?? 'Fee'} — ${inst.label}`,
      dueDate: inst.dueDate.toISOString(),
      amountDuePaise: Math.max(0, inst.amountPaise - inst.paidPaise),
      isOverdue: inst.dueDate.getTime() < now.getTime()
    })),
    ...upcomingFullFeesRaw
      .filter((fee) => fee.dueDate !== undefined)
      .map((fee) => ({
        studentFeeId: fee._id.toString(),
        studentId:
          fee.studentId && '_id' in fee.studentId
            ? fee.studentId._id.toString()
            : String(fee.studentId),
        studentName: fee.studentId?.fullName ?? 'Student',
        studentCode: fee.studentId?.studentCode ?? '',
        branchName: fee.branchId?.name ?? '',
        title: fee.title,
        dueDate: fee.dueDate!.toISOString(),
        amountDuePaise: Math.max(0, fee.totalAmountPaise - fee.paidAmountPaise),
        isOverdue: fee.dueDate!.getTime() < now.getTime()
      }))
  ]
    .sort((a, b) => new Date(a.dueDate).getTime() - new Date(b.dueDate).getTime())
    .slice(0, 8);

  return {
    filters: {
      branchId: branchObjId ? branchObjId.toString() : 'ALL',
      branchName,
      fromDate: fromDate.toISOString(),
      toDate: toDate.toISOString()
    },
    metrics: {
      totalActiveStudents,
      totalTeachers,
      totalActiveBranches,
      feesCollectedInPeriodPaise,
      outstandingBalancePaise,
      overdueBalancePaise,
      totalExpectedPaise
    },
    recentPayments: recentPaymentsRaw.map((p) => ({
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
    })),
    upcomingDues,
    recentActivity: recentAuditRaw.map((entry) => ({
      id: entry._id.toString(),
      action: entry.action,
      targetType: entry.targetType,
      actorRole: entry.actorRole,
      createdAt: entry.createdAt.toISOString(),
      summary: summarizeAuditAction(entry.action, entry.targetType)
    }))
  };
}
