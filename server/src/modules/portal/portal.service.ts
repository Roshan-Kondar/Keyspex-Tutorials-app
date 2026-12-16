import type mongoose from 'mongoose';
import { getEnv } from '../../config/env.js';
import { assertParentChildAccess, assertValidObjectId } from '../../middleware/authorize.js';
import { AppError } from '../../middleware/errorHandler.js';
import { AssessmentModel, type ExamType } from '../../models/Assessment.js';
import { AttendanceRecordModel, type AttendanceStatus } from '../../models/AttendanceRecord.js';
import { BranchModel } from '../../models/Branch.js';
import { ClassBatchModel } from '../../models/ClassBatch.js';
import { ClassworkTaskModel } from '../../models/ClassworkTask.js';
import { DAYS_OF_WEEK, type DayOfWeek } from '../../models/enums.js';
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
import { StudentMarkModel } from '../../models/StudentMark.js';
import { StudentNotificationModel } from '../../models/StudentNotification.js';
import { StudyMaterialModel, type MaterialType } from '../../models/StudyMaterial.js';
import { SubjectModel } from '../../models/Subject.js';
import { TimetableEntryModel } from '../../models/TimetableEntry.js';
import { UserModel } from '../../models/User.js';
import { resolveStorageProvider } from '../../services/storage/storage.provider.js';
import type { ParentAuthContext, PortalAuthContext } from '../../types/express.js';
import { buildPagination, toPaginatedResult } from '../../utils/pagination.js';
import { buildUpiPaymentLink } from '../notifications/notification.service.js';

export interface PortalCapabilities {
  canPayFees: boolean;
  hasChildSwitcher: boolean;
}

export interface ResolvedPortalScope {
  instituteId: string;
  studentId: string;
  branchId: string;
  classBatchId: string | null;
  studentCode: string;
  relationship?: string;
}

const JS_DAY_TO_ENUM: DayOfWeek[] = [
  'SUNDAY',
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY'
];

/**
 * Encapsulates all Student and Parent portal queries, access scoping,
 * visibility rules, and Parent-only fee/payment capabilities in one place.
 */
export class PortalService {
  private getCapabilities(actor: PortalAuthContext): PortalCapabilities {
    const isParent = actor.role === 'PARENT';
    return {
      canPayFees: isParent,
      hasChildSwitcher: isParent
    };
  }

  private assertFeeAccess(actor: PortalAuthContext): void {
    if (actor.role !== 'PARENT') {
      throw new AppError(
        403,
        'FEES_PARENT_ONLY',
        'Fees and payment options are available only on the Parent portal'
      );
    }
  }

  private getFeedbackVisibilityFilter(actor: PortalAuthContext): Record<string, unknown> {
    return actor.role === 'PARENT' ? {} : { visibility: 'PARENT_AND_STUDENT' };
  }

  private getTodayDayOfWeek(): DayOfWeek {
    return JS_DAY_TO_ENUM[new Date().getDay()] ?? 'MONDAY';
  }

  private getTodayDateKey(): string {
    return new Date().toISOString().slice(0, 10);
  }

  private resolveMonthBounds(month?: string) {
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

  private summarizeAttendanceRecords(records: Array<{ status: AttendanceStatus }>) {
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

  private async resolveTeacherNameMap(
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

  private async loadLinkedChildren(auth: ParentAuthContext) {
    const links = await GuardianLinkModel.find({
      instituteId: auth.instituteId,
      parentUserId: auth.userId,
      status: 'ACTIVE'
    })
      .sort({ createdAt: 1 })
      .lean();

    const studentIds = links.map((l) => l.studentId);
    const linkByStudentId = new Map(links.map((l) => [l.studentId.toString(), l]));

    const students =
      studentIds.length > 0
        ? await StudentModel.find({
            _id: { $in: studentIds },
            instituteId: auth.instituteId
          })
            .populate<{
              branchId: { _id: mongoose.Types.ObjectId; name: string; code: string } | null;
            }>('branchId', 'name code')
            .populate<{
              classBatchId: { _id: mongoose.Types.ObjectId; name: string; code: string } | null;
            }>('classBatchId', 'name code')
            .sort({ fullName: 1 })
            .lean()
        : [];

    return students.map((s) => {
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
    });
  }

  private async resolveScope(
    actor: PortalAuthContext,
    requestedStudentId?: string
  ): Promise<ResolvedPortalScope> {
    if (actor.role === 'STUDENT') {
      if (requestedStudentId && requestedStudentId !== actor.studentId) {
        throw new AppError(403, 'FORBIDDEN', 'Students can only access their own portal records');
      }
      return {
        instituteId: actor.instituteId,
        studentId: actor.studentId,
        branchId: actor.branchId,
        classBatchId: actor.classBatchId,
        studentCode: actor.studentCode
      };
    }

    let targetStudentId = requestedStudentId;
    if (!targetStudentId) {
      const children = await this.loadLinkedChildren(actor);
      const preferred =
        children.find((c) => c.enrollmentStatus === 'ACTIVE') ?? children[0] ?? null;
      if (!preferred) {
        throw new AppError(
          403,
          'PARENT_NO_LINKED_STUDENTS',
          'No active students are linked to this parent account'
        );
      }
      targetStudentId = preferred.id;
    }

    const childScope = await assertParentChildAccess(actor, targetStudentId);
    return {
      instituteId: childScope.instituteId,
      studentId: childScope.studentId,
      branchId: childScope.branchId,
      classBatchId: childScope.classBatchId,
      studentCode: childScope.studentCode,
      relationship: childScope.relationship
    };
  }

  private async countUnreadNotifications(actor: PortalAuthContext): Promise<number> {
    if (actor.role === 'PARENT') {
      return ParentNotificationModel.countDocuments({
        instituteId: actor.instituteId,
        parentUserId: actor.userId,
        readAt: { $exists: false }
      });
    }
    return StudentNotificationModel.countDocuments({
      instituteId: actor.instituteId,
      studentId: actor.studentId,
      readAt: { $exists: false }
    });
  }

  private async queryChildProfile(scope: ResolvedPortalScope) {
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

  private async queryChildTimetable(
    scope: ResolvedPortalScope,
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

    const teacherNameMap = await this.resolveTeacherNameMap(entries.map((e) => e.teacherId));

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

  private async queryChildMarks(
    scope: ResolvedPortalScope,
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

  private async queryChildReviews(
    actor: PortalAuthContext,
    scope: ResolvedPortalScope,
    query: {
      category?: FeedbackCategory | 'ALL';
      subjectId?: string;
      page?: number;
      limit?: number;
    }
  ) {
    const baseFilter: Record<string, unknown> = {
      instituteId: scope.instituteId,
      studentId: scope.studentId,
      ...this.getFeedbackVisibilityFilter(actor)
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
      this.resolveTeacherNameMap(rows.map((r) => r.teacherId)),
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

  private async queryChildMaterials(
    scope: ResolvedPortalScope,
    query: {
      subjectId?: string;
      materialType?: MaterialType | 'ALL';
      search?: string;
      page?: number;
      limit?: number;
    }
  ) {
    if (!scope.classBatchId) {
      const { page, limit } = buildPagination(query.page, query.limit);
      return {
        subjects: [],
        ...toPaginatedResult([], 0, page, limit)
      };
    }

    const baseScope = {
      instituteId: scope.instituteId,
      branchId: scope.branchId,
      classBatchId: scope.classBatchId,
      status: 'ACTIVE' as const
    };

    const filter: Record<string, unknown> = { ...baseScope };
    if (query.subjectId && query.subjectId !== 'ALL') {
      assertValidObjectId(query.subjectId, 'subjectId');
      filter.subjectId = query.subjectId;
    }
    if (query.materialType && query.materialType !== 'ALL') {
      filter.materialType = query.materialType;
    }
    if (query.search?.trim()) {
      const regex = new RegExp(
        query.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
        'i'
      );
      filter.$or = [{ title: regex }, { description: regex }];
    }

    const { page, limit, skip } = buildPagination(query.page, query.limit);

    const [materials, total, distinctSubjectIds] = await Promise.all([
      StudyMaterialModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .populate<{ subjectId: { _id: mongoose.Types.ObjectId; name: string; code: string } | null }>(
          'subjectId',
          'name code'
        )
        .populate<{
          teacherId: { _id: mongoose.Types.ObjectId; userId: mongoose.Types.ObjectId } | null;
        }>('teacherId', 'userId')
        .lean(),
      StudyMaterialModel.countDocuments(filter),
      StudyMaterialModel.distinct('subjectId', baseScope)
    ]);

    const [teacherNameMap, subjects] = await Promise.all([
      this.resolveTeacherNameMap(materials.map((m) => m.teacherId)),
      distinctSubjectIds.length > 0
        ? SubjectModel.find({ _id: { $in: distinctSubjectIds }, instituteId: scope.instituteId })
            .select('name code')
            .sort({ name: 1 })
            .lean()
        : Promise.resolve([])
    ]);

    const items = materials.map((m) => ({
      id: m._id.toString(),
      title: m.title,
      description: m.description,
      materialType: m.materialType,
      subjectId: m.subjectId?._id ? m.subjectId._id.toString() : String(m.subjectId),
      subjectName: m.subjectId?.name ?? 'Subject',
      subjectCode: m.subjectId?.code ?? '',
      teacherName: m.teacherId?._id
        ? teacherNameMap.get(m.teacherId._id.toString()) ?? 'Faculty'
        : 'Institute',
      externalUrl: m.externalUrl,
      fileName: m.fileName,
      mimeType: m.mimeType,
      fileSizeBytes: m.fileSizeBytes,
      contentText: m.contentText,
      downloadable: Boolean(
        (m.materialType === 'PDF' || m.materialType === 'IMAGE') && m.storageKey
      ),
      createdAt: m.createdAt.toISOString()
    }));

    return {
      subjects: subjects.map((s) => ({
        id: s._id.toString(),
        name: s.name,
        code: s.code
      })),
      ...toPaginatedResult(items, total, page, limit)
    };
  }

  private async queryChildFeeBundle(scope: ResolvedPortalScope) {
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

  // --- Public Encapsulated Portal API ---

  async getContext(actor: PortalAuthContext) {
    const capabilities = this.getCapabilities(actor);
    const unreadNotificationsCount = await this.countUnreadNotifications(actor);

    if (actor.role === 'PARENT') {
      const children = await this.loadLinkedChildren(actor);
      return {
        role: actor.role,
        capabilities,
        unreadNotificationsCount,
        children
      };
    }

    return {
      role: actor.role,
      capabilities,
      unreadNotificationsCount,
      children: []
    };
  }

  async getParentChildren(auth: ParentAuthContext) {
    const [children, unreadNotificationsCount] = await Promise.all([
      this.loadLinkedChildren(auth),
      this.countUnreadNotifications(auth)
    ]);
    return { unreadNotificationsCount, children };
  }

  async getProfile(actor: PortalAuthContext, studentId?: string) {
    if (actor.role === 'PARENT') {
      const [parentUser, institute, children] = await Promise.all([
        UserModel.findOne({ _id: actor.userId, instituteId: actor.instituteId })
          .select('name loginId email phone lastLoginAt')
          .lean(),
        InstituteModel.findById(actor.instituteId)
          .select('name currency contactPhone address')
          .lean(),
        this.loadLinkedChildren(actor)
      ]);

      if (!parentUser || !institute) {
        throw new AppError(404, 'PARENT_PROFILE_NOT_FOUND', 'Parent profile could not be loaded');
      }

      const activeScope = await this.resolveScope(actor, studentId).catch(() => null);
      const activeStudentProfile = activeScope
        ? await this.queryChildProfile(activeScope).catch(() => null)
        : null;

      return {
        role: actor.role,
        capabilities: this.getCapabilities(actor),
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
        student: activeStudentProfile?.student ?? null,
        branch: activeStudentProfile?.branch ?? null,
        classBatch: activeStudentProfile?.classBatch ?? null,
        children
      };
    }

    const scope = await this.resolveScope(actor);
    const profile = await this.queryChildProfile(scope);
    return {
      role: actor.role,
      capabilities: this.getCapabilities(actor),
      parent: null,
      children: [],
      ...profile
    };
  }

  async getHome(actor: PortalAuthContext, studentId?: string) {
    const scope = await this.resolveScope(actor, studentId);
    const todayDayOfWeek = this.getTodayDayOfWeek();
    const todayDateKey = this.getTodayDateKey();
    const currentMonthKey = todayDateKey.slice(0, 7);
    const todayStartUtc = new Date(`${todayDateKey}T00:00:00.000Z`);

    const [
      profile,
      todayAttendance,
      monthAttendanceRecords,
      todayTimetable,
      marksResult,
      recentReviewsResult,
      materialsResult,
      upcomingExam,
      feeBundle,
      unreadNotificationsCount
    ] = await Promise.all([
      this.queryChildProfile(scope),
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
      this.queryChildTimetable(scope, todayDayOfWeek),
      this.queryChildMarks(scope, { page: 1, limit: 3 }),
      this.queryChildReviews(actor, scope, { page: 1, limit: 2 }),
      this.queryChildMaterials(scope, { page: 1, limit: 3 }),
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
      actor.role === 'PARENT' ? this.queryChildFeeBundle(scope) : Promise.resolve(null),
      this.countUnreadNotifications(actor)
    ]);

    const monthStats = this.summarizeAttendanceRecords(monthAttendanceRecords);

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
      feeSummary: feeBundle ? feeBundle.summary : null,
      marksSummary: {
        averagePercent: marksResult.summary.averagePercent,
        totalTests: marksResult.summary.totalTests
      },
      recentMarks: marksResult.items,
      recentReviews: recentReviewsResult.items,
      recentMaterials: materialsResult.items,
      totalMaterialsCount: materialsResult.pagination.total,
      unreadNotificationsCount
    };
  }

  async getCalendar(
    actor: PortalAuthContext,
    query: {
      month?: string;
      date?: string;
      status?: AttendanceStatus | 'ALL';
      filter?: 'ALL' | 'ATTENDANCE' | 'EXAMS' | 'TASKS' | 'TIMETABLE';
    },
    studentId?: string
  ) {
    const scope = await this.resolveScope(actor, studentId);
    const { year, monthNum, monthKey, start, end, daysInMonth } = this.resolveMonthBounds(
      query.month
    );
    const monthRegex = new RegExp(`^${monthKey}-`);

    const timetableByDay: Record<
      DayOfWeek,
      Awaited<ReturnType<PortalService['queryChildTimetable']>>
    > = {
      MONDAY: [],
      TUESDAY: [],
      WEDNESDAY: [],
      THURSDAY: [],
      FRIDAY: [],
      SATURDAY: [],
      SUNDAY: []
    };

    const [attendanceRows, examRows, taskRows, timetableEntries] = await Promise.all([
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
        : Promise.resolve([]),
      scope.classBatchId
        ? ClassworkTaskModel.find({
            instituteId: scope.instituteId,
            branchId: scope.branchId,
            classBatchId: scope.classBatchId,
            status: 'ACTIVE',
            $or: [{ assignedDateKey: monthRegex }, { dueDateKey: monthRegex }]
          })
            .sort({ assignedDateKey: 1, createdAt: 1 })
            .populate<{
              subjectId: { _id: mongoose.Types.ObjectId; name: string; code: string } | null;
            }>('subjectId', 'name code')
            .populate<{
              teacherId: { _id: mongoose.Types.ObjectId; userId: mongoose.Types.ObjectId } | null;
            }>('teacherId', 'userId')
            .lean()
        : Promise.resolve([]),
      this.queryChildTimetable(scope, 'ALL')
    ]);

    for (const entry of timetableEntries) {
      timetableByDay[entry.dayOfWeek].push(entry);
    }
    for (const day of DAYS_OF_WEEK) {
      timetableByDay[day].sort((a, b) => a.startMinute - b.startMinute);
    }

    let scheduledDaysCount = 0;
    for (let d = 1; d <= daysInMonth; d += 1) {
      const weekday =
        JS_DAY_TO_ENUM[new Date(Date.UTC(year, monthNum - 1, d)).getUTCDay()] ?? 'MONDAY';
      if (timetableByDay[weekday].length > 0) {
        scheduledDaysCount += 1;
      }
    }

    const teacherNameMap = await this.resolveTeacherNameMap(taskRows.map((t) => t.teacherId));
    const stats = this.summarizeAttendanceRecords(attendanceRows);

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

    const formattedTasks = taskRows.map((t) => ({
      id: t._id.toString(),
      taskType: t.taskType,
      title: t.title,
      description: t.description,
      assignedDateKey: t.assignedDateKey,
      dueDateKey: t.dueDateKey,
      subjectId: t.subjectId?._id ? t.subjectId._id.toString() : String(t.subjectId),
      subjectName: t.subjectId?.name ?? 'Subject',
      subjectCode: t.subjectId?.code ?? '',
      teacherName: t.teacherId?._id
        ? teacherNameMap.get(t.teacherId._id.toString()) ?? 'Faculty'
        : 'Faculty'
    }));

    const filteredAttendance =
      query.filter && query.filter !== 'ALL' && query.filter !== 'ATTENDANCE'
        ? []
        : query.status && query.status !== 'ALL'
          ? formattedAttendance.filter((r) => r.status === query.status)
          : formattedAttendance;

    const filteredExams =
      query.filter && query.filter !== 'ALL' && query.filter !== 'EXAMS' ? [] : formattedExams;

    const filteredTasks =
      query.filter && query.filter !== 'ALL' && query.filter !== 'TASKS' ? [] : formattedTasks;

    const selectedDateDetail = query.date
      ? {
          dateKey: query.date,
          attendance: formattedAttendance.find((r) => r.dateKey === query.date) ?? null,
          exams: formattedExams.filter((e) => e.dateKey === query.date),
          tasks: formattedTasks.filter(
            (t) => t.assignedDateKey === query.date || t.dueDateKey === query.date
          )
        }
      : undefined;

    return {
      month: monthKey,
      summary: {
        ...stats,
        examsCount: formattedExams.length,
        classworkCount: formattedTasks.filter((t) => t.taskType === 'CLASSWORK').length,
        homeworkCount: formattedTasks.filter((t) => t.taskType === 'HOMEWORK').length,
        scheduledDaysCount
      },
      attendanceRecords: filteredAttendance,
      exams: filteredExams,
      tasks: filteredTasks,
      timetableByDay,
      ...(selectedDateDetail ? { selectedDateDetail } : {})
    };
  }

  async getMarks(
    actor: PortalAuthContext,
    query: {
      subjectId?: string;
      examType?: ExamType | 'ALL';
      page?: number;
      limit?: number;
    },
    studentId?: string
  ) {
    const scope = await this.resolveScope(actor, studentId);
    return this.queryChildMarks(scope, query);
  }

  async getReviews(
    actor: PortalAuthContext,
    query: {
      category?: FeedbackCategory | 'ALL';
      subjectId?: string;
      page?: number;
      limit?: number;
    },
    studentId?: string
  ) {
    const scope = await this.resolveScope(actor, studentId);
    return this.queryChildReviews(actor, scope, query);
  }

  async getTimetable(
    actor: PortalAuthContext,
    dayOfWeek?: DayOfWeek | 'ALL',
    studentId?: string
  ) {
    const scope = await this.resolveScope(actor, studentId);
    return this.queryChildTimetable(scope, dayOfWeek);
  }

  async getMaterials(
    actor: PortalAuthContext,
    query: {
      subjectId?: string;
      materialType?: MaterialType | 'ALL';
      search?: string;
      page?: number;
      limit?: number;
    },
    studentId?: string
  ) {
    const scope = await this.resolveScope(actor, studentId);
    return this.queryChildMaterials(scope, query);
  }

  async getMaterialDownload(
    actor: PortalAuthContext,
    materialId: string,
    studentId?: string
  ) {
    assertValidObjectId(materialId, 'materialId');
    const scope = await this.resolveScope(actor, studentId);

    if (!scope.classBatchId) {
      throw new AppError(404, 'MATERIAL_NOT_FOUND', 'Study material not found');
    }

    const material = await StudyMaterialModel.findOne({
      _id: materialId,
      instituteId: scope.instituteId,
      branchId: scope.branchId,
      classBatchId: scope.classBatchId,
      status: 'ACTIVE'
    }).lean();

    if (!material) {
      throw new AppError(404, 'MATERIAL_NOT_FOUND', 'Study material not found for your batch');
    }

    if (
      (material.materialType !== 'PDF' && material.materialType !== 'IMAGE') ||
      !material.storageKey
    ) {
      throw new AppError(
        400,
        'MATERIAL_NOT_DOWNLOADABLE',
        'Only PDF and image study materials have downloadable files'
      );
    }

    const provider = resolveStorageProvider();
    const { stream, sizeBytes } = await provider.getObjectStream(material.storageKey);

    return {
      stream,
      sizeBytes,
      mimeType: material.mimeType || 'application/octet-stream',
      fileName: material.fileName || `material-${material._id.toString()}`,
      materialType: material.materialType
    };
  }

  async getFees(actor: PortalAuthContext, studentId?: string) {
    this.assertFeeAccess(actor);
    const scope = await this.resolveScope(actor, studentId);
    return this.queryChildFeeBundle(scope);
  }

  async getPaymentReceipt(actor: PortalAuthContext, paymentId: string, studentId?: string) {
    this.assertFeeAccess(actor);
    const scope = await this.resolveScope(actor, studentId);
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

  async getNotifications(
    actor: PortalAuthContext,
    query: {
      studentId?: string;
      unreadOnly?: boolean;
      page?: number;
      limit?: number;
    },
    includeStudentUpiLink = false
  ) {
    const { page, limit, skip } = buildPagination(query.page, query.limit);

    if (actor.role === 'PARENT') {
      const filter: Record<string, unknown> = {
        instituteId: actor.instituteId,
        parentUserId: actor.userId
      };
      if (query.studentId) {
        const scope = await assertParentChildAccess(actor, query.studentId);
        filter.studentId = scope.studentId;
      }
      if (query.unreadOnly) {
        filter.readAt = { $exists: false };
      }

      const [rows, total, unreadCount] = await Promise.all([
        ParentNotificationModel.find(filter)
          .sort({ createdAt: -1 })
          .skip(skip)
          .limit(limit)
          .populate<{
            studentId: { _id: mongoose.Types.ObjectId; fullName: string; studentCode: string } | null;
          }>('studentId', 'fullName studentCode')
          .lean(),
        ParentNotificationModel.countDocuments(filter),
        this.countUnreadNotifications(actor)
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

    const filter: Record<string, unknown> = {
      instituteId: actor.instituteId,
      studentId: actor.studentId
    };
    if (query.unreadOnly) {
      filter.readAt = { $exists: false };
    }

    const [rows, total, unreadCount] = await Promise.all([
      StudentNotificationModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      StudentNotificationModel.countDocuments(filter),
      this.countUnreadNotifications(actor)
    ]);

    const items = rows.map((n) => ({
      id: n._id.toString(),
      type: n.type,
      title: n.title,
      body: n.body,
      referenceType: n.referenceType,
      referenceId: n.referenceId,
      upiLink: includeStudentUpiLink ? n.upiLink : undefined,
      isRead: Boolean(n.readAt),
      readAt: n.readAt ? n.readAt.toISOString() : null,
      createdAt: n.createdAt.toISOString()
    }));

    return {
      unreadCount,
      ...toPaginatedResult(items, total, page, limit)
    };
  }

  async markNotificationRead(actor: PortalAuthContext, notificationId: string) {
    assertValidObjectId(notificationId, 'notificationId');

    if (actor.role === 'PARENT') {
      const updated = await ParentNotificationModel.findOneAndUpdate(
        {
          _id: notificationId,
          instituteId: actor.instituteId,
          parentUserId: actor.userId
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

    const updated = await StudentNotificationModel.findOneAndUpdate(
      {
        _id: notificationId,
        instituteId: actor.instituteId,
        studentId: actor.studentId
      },
      { $set: { readAt: new Date() } },
      { returnDocument: 'after' }
    ).lean();

    if (!updated) {
      throw new AppError(404, 'NOTIFICATION_NOT_FOUND', 'Notification not found');
    }

    return {
      id: updated._id.toString(),
      type: updated.type,
      title: updated.title,
      body: updated.body,
      referenceType: updated.referenceType,
      referenceId: updated.referenceId,
      upiLink: undefined,
      isRead: true,
      readAt: updated.readAt ? updated.readAt.toISOString() : null,
      createdAt: updated.createdAt.toISOString()
    };
  }

  async markAllNotificationsRead(actor: PortalAuthContext) {
    if (actor.role === 'PARENT') {
      const result = await ParentNotificationModel.updateMany(
        {
          instituteId: actor.instituteId,
          parentUserId: actor.userId,
          readAt: { $exists: false }
        },
        { $set: { readAt: new Date() } }
      );
      return { modifiedCount: result.modifiedCount };
    }

    const result = await StudentNotificationModel.updateMany(
      {
        instituteId: actor.instituteId,
        studentId: actor.studentId,
        readAt: { $exists: false }
      },
      { $set: { readAt: new Date() } }
    );
    return { modifiedCount: result.modifiedCount };
  }
}

export const portalService = new PortalService();
