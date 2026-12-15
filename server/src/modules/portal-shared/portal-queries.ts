import type mongoose from 'mongoose';
import { getEnv } from '../../config/env.js';
import { assertValidObjectId } from '../../middleware/authorize.js';
import { AppError } from '../../middleware/errorHandler.js';
import type { ExamType } from '../../models/Assessment.js';
import { BranchModel } from '../../models/Branch.js';
import { ClassBatchModel } from '../../models/ClassBatch.js';
import { type DayOfWeek } from '../../models/enums.js';
import { InstallmentModel } from '../../models/Installment.js';
import { InstituteModel } from '../../models/Institute.js';
import { PaymentModel } from '../../models/Payment.js';
import { StudentModel } from '../../models/Student.js';
import { StudentFeeModel } from '../../models/StudentFee.js';
import { StudentMarkModel } from '../../models/StudentMark.js';
import { TimetableEntryModel } from '../../models/TimetableEntry.js';
import { UserModel } from '../../models/User.js';
import { buildPagination, toPaginatedResult } from '../../utils/pagination.js';
import { buildUpiPaymentLink } from '../notifications/notification.service.js';

export interface ChildPortalScope {
  instituteId: string;
  studentId: string;
  branchId: string;
  classBatchId: string | null;
  studentCode: string;
}

export const JS_DAY_TO_ENUM: DayOfWeek[] = [
  'SUNDAY',
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY'
];

export function getTodayDayOfWeek(): DayOfWeek {
  return JS_DAY_TO_ENUM[new Date().getDay()] ?? 'MONDAY';
}

export function getTodayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

export function resolveMonthBounds(month?: string) {
  const now = new Date();
  let year = now.getUTCFullYear();
  let monthNum = now.getUTCMonth() + 1;

  if (month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    const [yStr, mStr] = month.split('-');
    year = Number.parseInt(yStr ?? String(year), 10);
    monthNum = Number.parseInt(mStr ?? String(monthNum), 10);
  }

  const monthKey = `${year}-${String(monthNum).padStart(2, '0')}`;
  const start = new Date(Date.UTC(year, monthNum - 1, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, monthNum, 0, 23, 59, 59, 999));
  const daysInMonth = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();

  return { year, monthNum, monthKey, start, end, daysInMonth };
}

export async function resolveTeacherNameMap(
  teacherRefs: Array<
    { _id: mongoose.Types.ObjectId; userId?: mongoose.Types.ObjectId } | null | undefined
  >
): Promise<Map<string, string>> {
  const userIds = teacherRefs
    .map((t) => t?.userId)
    .filter((id): id is mongoose.Types.ObjectId => Boolean(id));

  if (userIds.length === 0) {
    return new Map();
  }

  const users = await UserModel.find({ _id: { $in: userIds } }).select('name').lean();
  const userNameById = new Map(users.map((u) => [u._id.toString(), u.name]));

  const teacherNameById = new Map<string, string>();
  for (const t of teacherRefs) {
    if (t?._id && t.userId) {
      const name = userNameById.get(t.userId.toString());
      if (name) {
        teacherNameById.set(t._id.toString(), name);
      }
    }
  }
  return teacherNameById;
}

export async function queryChildFeeBundle(scope: ChildPortalScope) {
  const now = new Date();
  const [institute, fees, installments, payments] = await Promise.all([
    InstituteModel.findById(scope.instituteId)
      .select('name currency settings.upiMerchantVpa settings.upiMerchantName')
      .lean(),
    StudentFeeModel.find({ instituteId: scope.instituteId, studentId: scope.studentId })
      .sort({ createdAt: -1 })
      .lean(),
    InstallmentModel.find({ instituteId: scope.instituteId, studentId: scope.studentId })
      .sort({ sequenceNumber: 1 })
      .lean(),
    PaymentModel.find({ instituteId: scope.instituteId, studentId: scope.studentId })
      .sort({ paidAt: -1, createdAt: -1 })
      .lean()
  ]);

  const env = getEnv();
  const merchantVpa = institute?.settings?.upiMerchantVpa || env.UPI_MERCHANT_VPA;
  const merchantName =
    institute?.settings?.upiMerchantName || institute?.name || env.UPI_MERCHANT_NAME;

  const reversedIds = new Set(
    payments
      .filter((p) => p.entryType === 'REVERSAL' && p.reversesPaymentId)
      .map((p) => p.reversesPaymentId!.toString())
  );

  const installmentsByFee = new Map<string, typeof installments>();
  for (const inst of installments) {
    const key = inst.studentFeeId.toString();
    const list = installmentsByFee.get(key) ?? [];
    list.push(inst);
    installmentsByFee.set(key, list);
  }

  let totalPayablePaise = 0;
  let totalPaidPaise = 0;
  let overduePaise = 0;
  let nextDueDate: string | null = null;
  let primaryUpiLink: string | undefined;

  const formattedFees = fees.map((fee) => {
    const feeInsts = installmentsByFee.get(fee._id.toString()) ?? [];
    const outstanding = Math.max(0, fee.totalAmountPaise - fee.paidAmountPaise);
    let feeOverdue = 0;

    if (fee.status !== 'CANCELLED') {
      totalPayablePaise += fee.totalAmountPaise;
      totalPaidPaise += fee.paidAmountPaise;

      if (fee.paymentMode === 'INSTALLMENT') {
        for (const inst of feeInsts) {
          const rem = Math.max(0, inst.amountPaise - inst.paidPaise);
          if (rem > 0) {
            const dueIso = inst.dueDate.toISOString();
            if (!nextDueDate || dueIso < nextDueDate) {
              nextDueDate = dueIso;
            }
            if (inst.dueDate.getTime() < now.getTime()) {
              feeOverdue += rem;
            }
          }
        }
      } else if (outstanding > 0 && fee.dueDate) {
        const dueIso = fee.dueDate.toISOString();
        if (!nextDueDate || dueIso < nextDueDate) {
          nextDueDate = dueIso;
        }
        if (fee.dueDate.getTime() < now.getTime()) {
          feeOverdue = outstanding;
        }
      }
      overduePaise += feeOverdue;
    }

    const upiLink =
      fee.status !== 'CANCELLED' && outstanding > 0
        ? buildUpiPaymentLink({
            vpa: merchantVpa,
            merchantName,
            amountPaise: outstanding,
            currency: fee.currency,
            transactionRef: `KSPX-${fee._id.toString().slice(-8).toUpperCase()}`,
            note: `${scope.studentCode} ${fee.title}`
          })
        : undefined;

    if (!primaryUpiLink && upiLink) {
      primaryUpiLink = upiLink;
    }

    return {
      id: fee._id.toString(),
      title: fee.title,
      sourceType: fee.sourceType,
      paymentMode: fee.paymentMode,
      currency: fee.currency,
      totalAmountPaise: fee.totalAmountPaise,
      paidAmountPaise: fee.paidAmountPaise,
      outstandingPaise: outstanding,
      overduePaise: feeOverdue,
      dueDate: fee.dueDate?.toISOString() ?? null,
      status:
        fee.status === 'CANCELLED'
          ? ('CANCELLED' as const)
          : outstanding === 0
            ? ('PAID' as const)
            : feeOverdue > 0
              ? ('OVERDUE' as const)
              : fee.paidAmountPaise > 0
                ? ('PARTIAL' as const)
                : ('PENDING' as const),
      upiLink,
      installments: feeInsts.map((inst) => {
        const remaining = Math.max(0, inst.amountPaise - inst.paidPaise);
        const isOverdue = remaining > 0 && inst.dueDate.getTime() < now.getTime();
        return {
          id: inst._id.toString(),
          sequenceNumber: inst.sequenceNumber,
          label: inst.label,
          dueDate: inst.dueDate.toISOString(),
          amountPaise: inst.amountPaise,
          paidPaise: inst.paidPaise,
          remainingPaise: remaining,
          status: isOverdue ? ('OVERDUE' as const) : inst.status
        };
      }),
      createdAt: fee.createdAt.toISOString()
    };
  });

  const outstandingPaise = Math.max(0, totalPayablePaise - totalPaidPaise);

  return {
    summary: {
      currency: institute?.currency ?? env.DEFAULT_CURRENCY,
      totalPayablePaise,
      totalPaidPaise,
      outstandingPaise,
      overduePaise,
      nextDueDate,
      primaryUpiLink
    },
    fees: formattedFees,
    payments: payments.map((p) => ({
      id: p._id.toString(),
      studentFeeId: p.studentFeeId.toString(),
      entryType: p.entryType,
      amountPaise: p.amountPaise,
      currency: p.currency,
      method: p.method,
      referenceNumber: p.referenceNumber,
      receiptNumber: p.receiptNumber,
      paidAt: p.paidAt.toISOString(),
      notes: p.notes,
      isReversed: reversedIds.has(p._id.toString())
    }))
  };
}

export async function queryChildProfile(scope: ChildPortalScope) {
  const [student, institute, branch, classBatch] = await Promise.all([
    StudentModel.findOne({ _id: scope.studentId, instituteId: scope.instituteId }).lean(),
    InstituteModel.findById(scope.instituteId).select('name currency contactPhone address').lean(),
    BranchModel.findOne({ _id: scope.branchId, instituteId: scope.instituteId })
      .select('name code address city phone')
      .lean(),
    scope.classBatchId
      ? ClassBatchModel.findOne({ _id: scope.classBatchId, instituteId: scope.instituteId })
          .select('name code academicYear')
          .lean()
      : Promise.resolve(null)
  ]);

  if (!student || !institute || !branch) {
    throw new AppError(404, 'STUDENT_PROFILE_NOT_FOUND', 'Student profile could not be loaded');
  }

  return {
    student: {
      id: student._id.toString(),
      studentCode: student.studentCode,
      fullName: student.fullName,
      phone: student.phone,
      email: student.email,
      enrollmentStatus: student.enrollmentStatus,
      admissionDate: student.admissionDate.toISOString(),
      guardianName: student.guardianName,
      guardianPhone: student.guardianPhone,
      guardianRelation: student.guardianRelation
    },
    institute: {
      id: institute._id.toString(),
      name: institute.name,
      currency: institute.currency,
      contactPhone: institute.contactPhone,
      address: institute.address
    },
    branch: {
      id: branch._id.toString(),
      name: branch.name,
      code: branch.code,
      address: branch.address,
      city: branch.city,
      phone: branch.phone
    },
    classBatch: classBatch
      ? {
          id: classBatch._id.toString(),
          name: classBatch.name,
          code: classBatch.code,
          academicYear: classBatch.academicYear
        }
      : null
  };
}

export async function queryChildTimetable(
  scope: ChildPortalScope,
  dayOfWeek?: DayOfWeek | 'ALL'
) {
  if (!scope.classBatchId) {
    return [];
  }

  const filter: Record<string, unknown> = {
    instituteId: scope.instituteId,
    branchId: scope.branchId,
    classBatchId: scope.classBatchId,
    status: 'ACTIVE'
  };

  if (dayOfWeek && dayOfWeek !== 'ALL') {
    filter.dayOfWeek = dayOfWeek;
  }

  const entries = await TimetableEntryModel.find(filter)
    .sort({ dayOfWeek: 1, startMinute: 1 })
    .populate<{ subjectId: { _id: mongoose.Types.ObjectId; name: string; code: string } | null }>(
      'subjectId',
      'name code'
    )
    .populate<{
      teacherId: { _id: mongoose.Types.ObjectId; userId: mongoose.Types.ObjectId } | null;
    }>('teacherId', 'userId')
    .lean();

  const teacherNameMap = await resolveTeacherNameMap(entries.map((e) => e.teacherId));

  return entries.map((e) => ({
    id: e._id.toString(),
    dayOfWeek: e.dayOfWeek,
    startTime: e.startTime,
    endTime: e.endTime,
    startMinute: e.startMinute,
    endMinute: e.endMinute,
    room: e.room,
    periodLabel: e.periodLabel,
    subjectId: e.subjectId?._id ? e.subjectId._id.toString() : String(e.subjectId),
    subjectName: e.subjectId?.name ?? 'Subject',
    subjectCode: e.subjectId?.code ?? '',
    teacherName: e.teacherId?._id
      ? teacherNameMap.get(e.teacherId._id.toString()) ?? 'Faculty'
      : 'Faculty'
  }));
}

export async function queryChildMarks(
  scope: ChildPortalScope,
  query: {
    subjectId?: string;
    examType?: ExamType | 'ALL';
    page?: number;
    limit?: number;
  }
) {
  if (query.subjectId && query.subjectId !== 'ALL') {
    assertValidObjectId(query.subjectId, 'subjectId');
  }

  const rawMarks = await StudentMarkModel.find({
    instituteId: scope.instituteId,
    studentId: scope.studentId
  })
    .populate<{
      assessmentId: {
        _id: mongoose.Types.ObjectId;
        title: string;
        examType: ExamType;
        examDate: Date;
        maxMarks: number;
        passingMarks?: number;
        remarks?: string;
        status: string;
        subjectId: { _id: mongoose.Types.ObjectId; name: string; code: string } | null;
      } | null;
    }>({
      path: 'assessmentId',
      populate: { path: 'subjectId', select: 'name code' }
    })
    .lean();

  const publishedAll = rawMarks
    .filter((m) => m.assessmentId && m.assessmentId.status === 'PUBLISHED')
    .map((m) => {
      const assessment = m.assessmentId!;
      const subjectId = assessment.subjectId?._id
        ? assessment.subjectId._id.toString()
        : String(assessment.subjectId);
      const subjectName = assessment.subjectId?.name ?? 'Subject';
      const subjectCode = assessment.subjectId?.code ?? '';
      const percent =
        m.isAbsent || m.obtainedMarks === null
          ? null
          : Math.round((m.obtainedMarks / assessment.maxMarks) * 1000) / 10;

      return {
        id: m._id.toString(),
        assessmentId: assessment._id.toString(),
        title: assessment.title,
        examType: assessment.examType,
        examDate: assessment.examDate.toISOString(),
        examDateMs: assessment.examDate.getTime(),
        subjectId,
        subjectName,
        subjectCode,
        maxMarks: assessment.maxMarks,
        passingMarks: assessment.passingMarks ?? null,
        obtainedMarks: m.obtainedMarks,
        isAbsent: m.isAbsent,
        percent,
        remarks: m.remarks ?? assessment.remarks
      };
    });

  const subjectOptionMap = new Map<string, { id: string; name: string; code: string }>();
  for (const row of publishedAll) {
    if (!subjectOptionMap.has(row.subjectId)) {
      subjectOptionMap.set(row.subjectId, {
        id: row.subjectId,
        name: row.subjectName,
        code: row.subjectCode
      });
    }
  }

  const filtered = publishedAll.filter((row) => {
    if (query.subjectId && query.subjectId !== 'ALL' && row.subjectId !== query.subjectId) {
      return false;
    }
    if (query.examType && query.examType !== 'ALL' && row.examType !== query.examType) {
      return false;
    }
    return true;
  });

  const attended = filtered.filter((r) => !r.isAbsent && r.percent !== null);
  const averagePercent =
    attended.length > 0
      ? Math.round(
          (attended.reduce((sum, r) => sum + (r.percent ?? 0), 0) / attended.length) * 10
        ) / 10
      : 0;
  const highestPercent =
    attended.length > 0 ? Math.max(...attended.map((r) => r.percent ?? 0)) : 0;

  const subjectStatsMap = new Map<
    string,
    { subjectId: string; subjectName: string; subjectCode: string; sum: number; count: number }
  >();
  for (const row of attended) {
    const cur = subjectStatsMap.get(row.subjectId) ?? {
      subjectId: row.subjectId,
      subjectName: row.subjectName,
      subjectCode: row.subjectCode,
      sum: 0,
      count: 0
    };
    cur.sum += row.percent ?? 0;
    cur.count += 1;
    subjectStatsMap.set(row.subjectId, cur);
  }

  const subjectAverages = Array.from(subjectStatsMap.values()).map((s) => ({
    subjectId: s.subjectId,
    subjectName: s.subjectName,
    subjectCode: s.subjectCode,
    testsCount: s.count,
    averagePercent: Math.round((s.sum / s.count) * 10) / 10
  }));

  const trend = [...attended]
    .sort((a, b) => a.examDateMs - b.examDateMs)
    .slice(-10)
    .map((r) => ({
      assessmentId: r.assessmentId,
      title: r.title,
      examDate: r.examDate,
      subjectName: r.subjectName,
      percent: r.percent ?? 0,
      obtainedMarks: r.obtainedMarks ?? 0,
      maxMarks: r.maxMarks
    }));

  const sortedNewest = [...filtered].sort((a, b) => b.examDateMs - a.examDateMs);
  const { page, limit, skip } = buildPagination(query.page, query.limit);
  const pageItems = sortedNewest
    .slice(skip, skip + limit)
    .map(({ examDateMs: _ms, ...rest }) => rest);

  return {
    summary: {
      totalTests: filtered.length,
      attendedTests: attended.length,
      averagePercent,
      highestPercent,
      subjectAverages,
      trend
    },
    subjects: Array.from(subjectOptionMap.values()).sort((a, b) => a.name.localeCompare(b.name)),
    ...toPaginatedResult(pageItems, sortedNewest.length, page, limit)
  };
}
