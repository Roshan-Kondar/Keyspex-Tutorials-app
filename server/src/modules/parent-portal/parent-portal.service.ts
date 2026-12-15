import type mongoose from 'mongoose';
import { assertParentChildAccess, assertValidObjectId } from '../../middleware/authorize.js';
import { AppError } from '../../middleware/errorHandler.js';
import { AssessmentModel, type ExamType } from '../../models/Assessment.js';
import { AttendanceRecordModel, type AttendanceStatus } from '../../models/AttendanceRecord.js';
import { BranchModel } from '../../models/Branch.js';
import type { DayOfWeek } from '../../models/enums.js';
import { GuardianLinkModel } from '../../models/GuardianLink.js';
import { InstallmentModel } from '../../models/Installment.js';
import { InstituteModel } from '../../models/Institute.js';
import { ParentNotificationModel } from '../../models/ParentNotification.js';
import { PaymentModel } from '../../models/Payment.js';
import { StudentModel } from '../../models/Student.js';
import { StudentFeeModel } from '../../models/StudentFee.js';
import {
  StudentFeedbackModel,
  type FeedbackCategory
} from '../../models/StudentFeedback.js';
import { SubjectModel } from '../../models/Subject.js';
import { UserModel } from '../../models/User.js';
import type { ParentAuthContext } from '../../types/express.js';
import { buildPagination, toPaginatedResult } from '../../utils/pagination.js';
import {
  getTodayDateKey,
  getTodayDayOfWeek,
  queryChildFeeBundle,
  queryChildMarks,
  queryChildProfile,
  queryChildTimetable,
  resolveMonthBounds,
  resolveTeacherNameMap
} from '../portal-shared/portal-queries.js';

function summarizeAttendanceRecords(records: Array<{ status: AttendanceStatus }>) {
  let present = 0;
  let absent = 0;
  let late = 0;
  let excused = 0;

  for (const r of records) {
    if (r.status === 'PRESENT') present += 1;
    else if (r.status === 'ABSENT') absent += 1;
    else if (r.status === 'LATE') late += 1;
    else if (r.status === 'EXCUSED') excused += 1;
  }

  const totalMarked = records.length;
  const attendancePct =
    totalMarked > 0 ? Math.round(((present + late) / totalMarked) * 1000) / 10 : 0;

  return {
    present,
    absent,
    late,
    excused,
    totalMarked,
    attendancePct
  };
}

export async function getParentChildren(auth: ParentAuthContext) {
  const [links, unreadNotificationsCount] = await Promise.all([
    GuardianLinkModel.find({
      instituteId: auth.instituteId,
      parentUserId: auth.userId,
      status: 'ACTIVE'
    })
      .sort({ createdAt: 1 })
      .lean(),
    ParentNotificationModel.countDocuments({
      instituteId: auth.instituteId,
      parentUserId: auth.userId,
      readAt: { $exists: false }
    })
  ]);

  const studentIds = links.map((l) => l.studentId);
  const linkByStudentId = new Map(links.map((l) => [l.studentId.toString(), l]));

  const students =
    studentIds.length > 0
      ? await StudentModel.find({
          _id: { $in: studentIds },
          instituteId: auth.instituteId
        })
          .populate<{ branchId: { _id: mongoose.Types.ObjectId; name: string; code: string } | null }>(
            'branchId',
            'name code'
          )
          .populate<{
            classBatchId: { _id: mongoose.Types.ObjectId; name: string; code: string } | null;
          }>('classBatchId', 'name code')
          .sort({ fullName: 1 })
          .lean()
      : [];

  return {
    unreadNotificationsCount,
    children: students.map((s) => {
      const id = s._id.toString();
      const link = linkByStudentId.get(id);
      return {
        id,
        studentCode: s.studentCode,
        fullName: s.fullName,
        enrollmentStatus: s.enrollmentStatus,
        relationship: link?.relationship ?? s.guardianRelation ?? 'Guardian',
        branchId: s.branchId?._id ? s.branchId._id.toString() : String(s.branchId),
        branchName: s.branchId?.name ?? 'Branch',
        classBatchId: s.classBatchId?._id ? s.classBatchId._id.toString() : null,
        classBatchName: s.classBatchId?.name ?? null
      };
    })
  };
}

export async function getParentProfile(auth: ParentAuthContext) {
  const [parentUser, institute, childrenData] = await Promise.all([
    UserModel.findOne({ _id: auth.userId, instituteId: auth.instituteId })
      .select('name loginId email phone lastLoginAt')
      .lean(),
    InstituteModel.findById(auth.instituteId)
      .select('name currency contactPhone address')
      .lean(),
    getParentChildren(auth)
  ]);

  if (!parentUser || !institute) {
    throw new AppError(404, 'PARENT_PROFILE_NOT_FOUND', 'Parent profile could not be loaded');
  }

  return {
    parent: {
      id: parentUser._id.toString(),
      name: parentUser.name,
      loginId: parentUser.loginId,
      email: parentUser.email,
      phone: parentUser.phone,
      lastLoginAt: parentUser.lastLoginAt ? parentUser.lastLoginAt.toISOString() : null
    },
    institute: {
      id: institute._id.toString(),
      name: institute.name,
      currency: institute.currency,
      contactPhone: institute.contactPhone,
      address: institute.address
    },
    children: childrenData.children
  };
}

export async function getParentChildHome(auth: ParentAuthContext, studentId: string) {
  const scope = await assertParentChildAccess(auth, studentId);
  const todayDayOfWeek = getTodayDayOfWeek();
  const todayDateKey = getTodayDateKey();
  const currentMonthKey = todayDateKey.slice(0, 7);
  const todayStartUtc = new Date(`${todayDateKey}T00:00:00.000Z`);

  const [
    profile,
    todayAttendance,
    monthAttendanceRecords,
    todayTimetable,
    marksResult,
    recentReviewsResult,
    upcomingExam,
    feeBundle,
    unreadNotificationsCount
  ] = await Promise.all([
    queryChildProfile(scope),
    AttendanceRecordModel.findOne({
      instituteId: scope.instituteId,
      studentId: scope.studentId,
      dateKey: todayDateKey
    })
      .select('status remarks dateKey')
      .lean(),
    AttendanceRecordModel.find({
      instituteId: scope.instituteId,
      studentId: scope.studentId,
      dateKey: { $regex: new RegExp(`^${currentMonthKey}-`) }
    })
      .select('status')
      .lean(),
    queryChildTimetable(scope, todayDayOfWeek),
    queryChildMarks(scope, { page: 1, limit: 3 }),
    getParentChildReviews(auth, studentId, { page: 1, limit: 2 }),
    scope.classBatchId
      ? AssessmentModel.findOne({
          instituteId: scope.instituteId,
          branchId: scope.branchId,
          classBatchId: scope.classBatchId,
          status: 'PUBLISHED',
          examDate: { $gte: todayStartUtc }
        })
          .sort({ examDate: 1 })
          .populate<{
            subjectId: { _id: mongoose.Types.ObjectId; name: string; code: string } | null;
          }>('subjectId', 'name code')
          .lean()
      : Promise.resolve(null),
    queryChildFeeBundle(scope),
    ParentNotificationModel.countDocuments({
      instituteId: auth.instituteId,
      parentUserId: auth.userId,
      readAt: { $exists: false }
    })
  ]);

  const monthStats = summarizeAttendanceRecords(monthAttendanceRecords);

  return {
    student: profile.student,
    relationship: scope.relationship,
    institute: profile.institute,
    branch: profile.branch,
    classBatch: profile.classBatch,
    todayDateKey,
    todayDayOfWeek,
    todayAttendance: todayAttendance
      ? {
          dateKey: todayAttendance.dateKey,
          status: todayAttendance.status,
          remarks: todayAttendance.remarks
        }
      : null,
    attendanceSummary: {
      month: currentMonthKey,
      ...monthStats
    },
    todayTimetable,
    upcomingExam: upcomingExam
      ? {
          id: upcomingExam._id.toString(),
          title: upcomingExam.title,
          examType: upcomingExam.examType,
          examDate: upcomingExam.examDate.toISOString(),
          dateKey: upcomingExam.examDate.toISOString().slice(0, 10),
          maxMarks: upcomingExam.maxMarks,
          subjectName: upcomingExam.subjectId?.name ?? 'Subject'
        }
      : null,
    feeSummary: feeBundle.summary,
    marksSummary: {
      averagePercent: marksResult.summary.averagePercent,
      totalTests: marksResult.summary.totalTests
    },
    recentMarks: marksResult.items,
    recentReviews: recentReviewsResult.items,
    unreadNotificationsCount
  };
}

export async function getParentChildCalendar(
  auth: ParentAuthContext,
  studentId: string,
  query: {
    month?: string;
    date?: string;
    status?: AttendanceStatus | 'ALL';
    filter?: 'ALL' | 'ATTENDANCE' | 'EXAMS';
  }
) {
  const scope = await assertParentChildAccess(auth, studentId);
  const { monthKey, start, end } = resolveMonthBounds(query.month);
  const monthRegex = new RegExp(`^${monthKey}-`);

  const [attendanceRows, examRows] = await Promise.all([
    AttendanceRecordModel.find({
      instituteId: scope.instituteId,
      studentId: scope.studentId,
      dateKey: monthRegex
    })
      .sort({ dateKey: -1 })
      .lean(),
    scope.classBatchId
      ? AssessmentModel.find({
          instituteId: scope.instituteId,
          branchId: scope.branchId,
          classBatchId: scope.classBatchId,
          status: 'PUBLISHED',
          examDate: { $gte: start, $lte: end }
        })
          .sort({ examDate: 1 })
          .populate<{
            subjectId: { _id: mongoose.Types.ObjectId; name: string; code: string } | null;
          }>('subjectId', 'name code')
          .lean()
      : Promise.resolve([])
  ]);

  const stats = summarizeAttendanceRecords(attendanceRows);

  const formattedAttendance = attendanceRows.map((r) => ({
    id: r._id.toString(),
    dateKey: r.dateKey,
    sessionDate: r.sessionDate.toISOString(),
    status: r.status,
    remarks: r.remarks
  }));

  const formattedExams = examRows.map((a) => ({
    id: a._id.toString(),
    title: a.title,
    examType: a.examType,
    examDate: a.examDate.toISOString(),
    dateKey: a.examDate.toISOString().slice(0, 10),
    maxMarks: a.maxMarks,
    passingMarks: a.passingMarks ?? null,
    subjectId: a.subjectId?._id ? a.subjectId._id.toString() : String(a.subjectId),
    subjectName: a.subjectId?.name ?? 'Subject',
    subjectCode: a.subjectId?.code ?? '',
    remarks: a.remarks
  }));

  const filteredAttendance =
    query.filter === 'EXAMS'
      ? []
      : query.status && query.status !== 'ALL'
        ? formattedAttendance.filter((r) => r.status === query.status)
        : formattedAttendance;

  const filteredExams = query.filter === 'ATTENDANCE' ? [] : formattedExams;

  const selectedDateDetail = query.date
    ? {
        dateKey: query.date,
        attendance: formattedAttendance.find((r) => r.dateKey === query.date) ?? null,
        exams: formattedExams.filter((e) => e.dateKey === query.date)
      }
    : undefined;

  return {
    month: monthKey,
    summary: {
      ...stats,
      examsCount: formattedExams.length
    },
    attendanceRecords: filteredAttendance,
    exams: filteredExams,
    ...(selectedDateDetail ? { selectedDateDetail } : {})
  };
}

export async function getParentChildMarks(
  auth: ParentAuthContext,
  studentId: string,
  query: {
    subjectId?: string;
    examType?: ExamType | 'ALL';
    page?: number;
    limit?: number;
  }
) {
  const scope = await assertParentChildAccess(auth, studentId);
  return queryChildMarks(scope, query);
}

export async function getParentChildReviews(
  auth: ParentAuthContext,
  studentId: string,
  query: {
    category?: FeedbackCategory | 'ALL';
    subjectId?: string;
    page?: number;
    limit?: number;
  }
) {
  const scope = await assertParentChildAccess(auth, studentId);

  const baseFilter: Record<string, unknown> = {
    instituteId: scope.instituteId,
    studentId: scope.studentId
  };

  const filter: Record<string, unknown> = { ...baseFilter };
  if (query.category && query.category !== 'ALL') {
    filter.category = query.category;
  }
  if (query.subjectId && query.subjectId !== 'ALL') {
    assertValidObjectId(query.subjectId, 'subjectId');
    filter.subjectId = query.subjectId;
  }

  const { page, limit, skip } = buildPagination(query.page, query.limit);

  const [rows, total, allForSummary, distinctSubjectIds] = await Promise.all([
    StudentFeedbackModel.find(filter)
      .sort({ publishedAt: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate<{ subjectId: { _id: mongoose.Types.ObjectId; name: string; code: string } | null }>(
        'subjectId',
        'name code'
      )
      .populate<{
        teacherId: { _id: mongoose.Types.ObjectId; userId: mongoose.Types.ObjectId } | null;
      }>('teacherId', 'userId')
      .populate<{ authorUserId: { _id: mongoose.Types.ObjectId; name: string } | null }>(
        'authorUserId',
        'name'
      )
      .lean(),
    StudentFeedbackModel.countDocuments(filter),
    StudentFeedbackModel.find(baseFilter).select('sentiment').lean(),
    StudentFeedbackModel.distinct('subjectId', { ...baseFilter, subjectId: { $ne: null } })
  ]);

  const [teacherNameMap, subjects] = await Promise.all([
    resolveTeacherNameMap(rows.map((r) => r.teacherId)),
    distinctSubjectIds.length > 0
      ? SubjectModel.find({ _id: { $in: distinctSubjectIds }, instituteId: scope.instituteId })
          .select('name code')
          .sort({ name: 1 })
          .lean()
      : Promise.resolve([])
  ]);

  let positiveCount = 0;
  let needsAttentionCount = 0;
  for (const row of allForSummary) {
    if (row.sentiment === 'POSITIVE') positiveCount += 1;
    else if (row.sentiment === 'NEEDS_ATTENTION') needsAttentionCount += 1;
  }

  const items = rows.map((r) => ({
    id: r._id.toString(),
    category: r.category,
    sentiment: r.sentiment,
    title: r.title,
    comment: r.comment,
    periodLabel: r.periodLabel,
    ratings: r.ratings,
    visibility: r.visibility,
    subjectId: r.subjectId?._id ? r.subjectId._id.toString() : null,
    subjectName: r.subjectId?.name ?? null,
    subjectCode: r.subjectId?.code ?? null,
    authorName: r.teacherId?._id
      ? teacherNameMap.get(r.teacherId._id.toString()) ?? r.authorUserId?.name ?? 'Faculty'
      : r.authorUserId?.name ?? 'Institute',
    authorRole: r.authorRole,
    publishedAt: r.publishedAt.toISOString()
  }));

  return {
    summary: {
      totalReviews: allForSummary.length,
      positiveCount,
      needsAttentionCount
    },
    subjects: subjects.map((s) => ({
      id: s._id.toString(),
      name: s.name,
      code: s.code
    })),
    ...toPaginatedResult(items, total, page, limit)
  };
}

export async function getParentChildTimetable(
  auth: ParentAuthContext,
  studentId: string,
  dayOfWeek?: DayOfWeek | 'ALL'
) {
  const scope = await assertParentChildAccess(auth, studentId);
  return queryChildTimetable(scope, dayOfWeek);
}

export async function getParentChildFees(auth: ParentAuthContext, studentId: string) {
  const scope = await assertParentChildAccess(auth, studentId);
  return queryChildFeeBundle(scope);
}

export async function getParentPaymentReceipt(
  auth: ParentAuthContext,
  studentId: string,
  paymentId: string
) {
  const scope = await assertParentChildAccess(auth, studentId);
  assertValidObjectId(paymentId, 'paymentId');

  const payment = await PaymentModel.findOne({
    _id: paymentId,
    instituteId: scope.instituteId,
    studentId: scope.studentId
  }).lean();

  if (!payment) {
    throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Payment record not found for this student');
  }

  const [fee, installment, institute, branch, student, isReversed] = await Promise.all([
    StudentFeeModel.findOne({ _id: payment.studentFeeId, instituteId: scope.instituteId })
      .select('title totalAmountPaise paidAmountPaise')
      .lean(),
    payment.installmentId
      ? InstallmentModel.findOne({ _id: payment.installmentId, instituteId: scope.instituteId })
          .select('label sequenceNumber')
          .lean()
      : Promise.resolve(null),
    InstituteModel.findById(scope.instituteId)
      .select('name address contactPhone')
      .lean(),
    BranchModel.findOne({ _id: payment.branchId, instituteId: scope.instituteId })
      .select('name code address city phone')
      .lean(),
    StudentModel.findOne({ _id: scope.studentId, instituteId: scope.instituteId })
      .select('studentCode fullName guardianName guardianPhone')
      .lean(),
    PaymentModel.exists({
      instituteId: scope.instituteId,
      reversesPaymentId: payment._id
    })
  ]);

  if (!institute || !branch || !student) {
    throw new AppError(404, 'RECEIPT_CONTEXT_NOT_FOUND', 'Unable to build payment receipt');
  }

  return {
    id: payment._id.toString(),
    receiptNumber: payment.receiptNumber,
    entryType: payment.entryType,
    isReversed: Boolean(isReversed),
    amountPaise: payment.amountPaise,
    currency: payment.currency,
    method: payment.method,
    referenceNumber: payment.referenceNumber,
    paidAt: payment.paidAt.toISOString(),
    notes: payment.notes,
    feeTitle: fee?.title ?? 'Tuition Fee',
    installmentLabel: installment?.label ?? null,
    institute: {
      name: institute.name,
      address: institute.address,
      contactPhone: institute.contactPhone
    },
    branch: {
      name: branch.name,
      code: branch.code,
      address: branch.address,
      city: branch.city,
      phone: branch.phone
    },
    student: {
      id: student._id.toString(),
      studentCode: student.studentCode,
      fullName: student.fullName,
      guardianName: student.guardianName,
      guardianPhone: student.guardianPhone
    },
    issuedAt: new Date().toISOString()
  };
}

export async function getParentNotifications(
  auth: ParentAuthContext,
  query: {
    studentId?: string;
    unreadOnly?: boolean;
    page?: number;
    limit?: number;
  }
) {
  const filter: Record<string, unknown> = {
    instituteId: auth.instituteId,
    parentUserId: auth.userId
  };

  if (query.studentId) {
    const scope = await assertParentChildAccess(auth, query.studentId);
    filter.studentId = scope.studentId;
  }
  if (query.unreadOnly) {
    filter.readAt = { $exists: false };
  }

  const { page, limit, skip } = buildPagination(query.page, query.limit);

  const [rows, total, unreadCount] = await Promise.all([
    ParentNotificationModel.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate<{ studentId: { _id: mongoose.Types.ObjectId; fullName: string; studentCode: string } | null }>(
        'studentId',
        'fullName studentCode'
      )
      .lean(),
    ParentNotificationModel.countDocuments(filter),
    ParentNotificationModel.countDocuments({
      instituteId: auth.instituteId,
      parentUserId: auth.userId,
      readAt: { $exists: false }
    })
  ]);

  const items = rows.map((n) => ({
    id: n._id.toString(),
    studentId: n.studentId?._id ? n.studentId._id.toString() : String(n.studentId),
    studentName: n.studentId?.fullName ?? 'Student',
    studentCode: n.studentId?.studentCode ?? '',
    type: n.type,
    title: n.title,
    body: n.body,
    referenceType: n.referenceType,
    referenceId: n.referenceId,
    upiLink: n.upiLink,
    isRead: Boolean(n.readAt),
    readAt: n.readAt ? n.readAt.toISOString() : null,
    createdAt: n.createdAt.toISOString()
  }));

  return {
    unreadCount,
    ...toPaginatedResult(items, total, page, limit)
  };
}

export async function markParentNotificationRead(
  auth: ParentAuthContext,
  notificationId: string
) {
  assertValidObjectId(notificationId, 'notificationId');

  const updated = await ParentNotificationModel.findOneAndUpdate(
    {
      _id: notificationId,
      instituteId: auth.instituteId,
      parentUserId: auth.userId
    },
    { $set: { readAt: new Date() } },
    { returnDocument: 'after' }
  ).lean();

  if (!updated) {
    throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found');
  }

  return {
    id: updated._id.toString(),
    studentId: updated.studentId.toString(),
    type: updated.type,
    title: updated.title,
    body: updated.body,
    referenceType: updated.referenceType,
    referenceId: updated.referenceId,
    upiLink: updated.upiLink,
    isRead: true,
    readAt: updated.readAt ? updated.readAt.toISOString() : null,
    createdAt: updated.createdAt.toISOString()
  };
}

export async function markAllParentNotificationsRead(auth: ParentAuthContext) {
  const result = await ParentNotificationModel.updateMany(
    {
      instituteId: auth.instituteId,
      parentUserId: auth.userId,
      readAt: { $exists: false }
    },
    { $set: { readAt: new Date() } }
  );

  return { modifiedCount: result.modifiedCount };
}
