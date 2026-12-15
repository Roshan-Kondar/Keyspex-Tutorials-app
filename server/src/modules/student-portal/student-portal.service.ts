import type mongoose from 'mongoose';
import { assertValidObjectId } from '../../middleware/authorize.js';
import { AppError } from '../../middleware/errorHandler.js';
import { AssessmentModel, type ExamType } from '../../models/Assessment.js';
import { ClassworkTaskModel } from '../../models/ClassworkTask.js';
import { DAYS_OF_WEEK, type DayOfWeek } from '../../models/enums.js';
import { StudentNotificationModel } from '../../models/StudentNotification.js';
import { StudyMaterialModel, type MaterialType } from '../../models/StudyMaterial.js';
import { SubjectModel } from '../../models/Subject.js';
import { resolveStorageProvider } from '../../services/storage/storage.provider.js';
import type { StudentAuthContext } from '../../types/express.js';
import { buildPagination, toPaginatedResult } from '../../utils/pagination.js';
import {
  getTodayDayOfWeek,
  JS_DAY_TO_ENUM,
  queryChildFeeBundle,
  queryChildMarks,
  queryChildProfile,
  queryChildTimetable,
  resolveMonthBounds,
  resolveTeacherNameMap
} from '../portal-shared/portal-queries.js';

export async function getStudentProfile(auth: StudentAuthContext) {
  return queryChildProfile(auth);
}

export async function getStudentTimetable(
  auth: StudentAuthContext,
  dayOfWeek?: DayOfWeek | 'ALL'
) {
  return queryChildTimetable(auth, dayOfWeek);
}

export async function getStudentMarks(
  auth: StudentAuthContext,
  query: {
    subjectId?: string;
    examType?: ExamType | 'ALL';
    page?: number;
    limit?: number;
  }
) {
  return queryChildMarks(auth, query);
}

export async function getStudentMaterials(
  auth: StudentAuthContext,
  query: {
    subjectId?: string;
    materialType?: MaterialType | 'ALL';
    search?: string;
    page?: number;
    limit?: number;
  }
) {
  if (!auth.classBatchId) {
    const { page, limit } = buildPagination(query.page, query.limit);
    return {
      subjects: [],
      ...toPaginatedResult([], 0, page, limit)
    };
  }

  const baseScope = {
    instituteId: auth.instituteId,
    branchId: auth.branchId,
    classBatchId: auth.classBatchId,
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
    resolveTeacherNameMap(materials.map((m) => m.teacherId)),
    distinctSubjectIds.length > 0
      ? SubjectModel.find({ _id: { $in: distinctSubjectIds }, instituteId: auth.instituteId })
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
    downloadable: Boolean((m.materialType === 'PDF' || m.materialType === 'IMAGE') && m.storageKey),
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

export async function getStudentMaterialDownload(auth: StudentAuthContext, materialId: string) {
  assertValidObjectId(materialId, 'materialId');

  if (!auth.classBatchId) {
    throw new AppError(404, 'MATERIAL_NOT_FOUND', 'Study material not found');
  }

  const material = await StudyMaterialModel.findOne({
    _id: materialId,
    instituteId: auth.instituteId,
    branchId: auth.branchId,
    classBatchId: auth.classBatchId,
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

export async function getStudentFees(auth: StudentAuthContext) {
  return queryChildFeeBundle(auth);
}

export async function getStudentNotifications(
  auth: StudentAuthContext,
  query: { unreadOnly?: boolean; page?: number; limit?: number }
) {
  const filter: Record<string, unknown> = {
    instituteId: auth.instituteId,
    studentId: auth.studentId
  };

  if (query.unreadOnly) {
    filter.readAt = { $exists: false };
  }

  const { page, limit, skip } = buildPagination(query.page, query.limit);

  const [rows, total, unreadCount] = await Promise.all([
    StudentNotificationModel.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    StudentNotificationModel.countDocuments(filter),
    StudentNotificationModel.countDocuments({
      instituteId: auth.instituteId,
      studentId: auth.studentId,
      readAt: { $exists: false }
    })
  ]);

  const items = rows.map((n) => ({
    id: n._id.toString(),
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

export async function markStudentNotificationRead(
  auth: StudentAuthContext,
  notificationId: string
) {
  assertValidObjectId(notificationId, 'notificationId');

  const updated = await StudentNotificationModel.findOneAndUpdate(
    {
      _id: notificationId,
      instituteId: auth.instituteId,
      studentId: auth.studentId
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
    upiLink: updated.upiLink,
    isRead: true,
    readAt: updated.readAt ? updated.readAt.toISOString() : null,
    createdAt: updated.createdAt.toISOString()
  };
}

export async function markAllStudentNotificationsRead(auth: StudentAuthContext) {
  const result = await StudentNotificationModel.updateMany(
    {
      instituteId: auth.instituteId,
      studentId: auth.studentId,
      readAt: { $exists: false }
    },
    { $set: { readAt: new Date() } }
  );

  return { modifiedCount: result.modifiedCount };
}

export async function getStudentHome(auth: StudentAuthContext) {
  const today = getTodayDayOfWeek();

  const [profile, todayTimetable, marksResult, materialsResult, feeBundle, unreadCount] =
    await Promise.all([
      queryChildProfile(auth),
      queryChildTimetable(auth, today),
      queryChildMarks(auth, { page: 1, limit: 3 }),
      getStudentMaterials(auth, { page: 1, limit: 3 }),
      queryChildFeeBundle(auth),
      StudentNotificationModel.countDocuments({
        instituteId: auth.instituteId,
        studentId: auth.studentId,
        readAt: { $exists: false }
      })
    ]);

  return {
    student: profile.student,
    institute: profile.institute,
    branch: profile.branch,
    classBatch: profile.classBatch,
    todayDayOfWeek: today,
    todayTimetable,
    feeSummary: feeBundle.summary,
    marksSummary: {
      averagePercent: marksResult.summary.averagePercent,
      totalTests: marksResult.summary.totalTests
    },
    recentMarks: marksResult.items,
    recentMaterials: materialsResult.items,
    totalMaterialsCount: materialsResult.pagination.total,
    unreadNotificationsCount: unreadCount
  };
}

export async function getStudentCalendar(auth: StudentAuthContext, month?: string) {
  const { year, monthNum, monthKey, start, end, daysInMonth } = resolveMonthBounds(month);

  const timetableByDay: Record<
    DayOfWeek,
    Awaited<ReturnType<typeof getStudentTimetable>>
  > = {
    MONDAY: [],
    TUESDAY: [],
    WEDNESDAY: [],
    THURSDAY: [],
    FRIDAY: [],
    SATURDAY: [],
    SUNDAY: []
  };

  if (!auth.classBatchId) {
    return {
      month: monthKey,
      summary: {
        examsCount: 0,
        classworkCount: 0,
        homeworkCount: 0,
        scheduledDaysCount: 0
      },
      timetableByDay,
      exams: [],
      tasks: []
    };
  }

  const monthRegex = new RegExp(`^${monthKey}-`);

  const [timetableEntries, assessments, tasks] = await Promise.all([
    queryChildTimetable(auth, 'ALL'),
    AssessmentModel.find({
      instituteId: auth.instituteId,
      branchId: auth.branchId,
      classBatchId: auth.classBatchId,
      status: 'PUBLISHED',
      examDate: { $gte: start, $lte: end }
    })
      .sort({ examDate: 1 })
      .populate<{ subjectId: { _id: mongoose.Types.ObjectId; name: string; code: string } | null }>(
        'subjectId',
        'name code'
      )
      .lean(),
    ClassworkTaskModel.find({
      instituteId: auth.instituteId,
      branchId: auth.branchId,
      classBatchId: auth.classBatchId,
      status: 'ACTIVE',
      $or: [{ assignedDateKey: monthRegex }, { dueDateKey: monthRegex }]
    })
      .sort({ assignedDateKey: 1, createdAt: 1 })
      .populate<{ subjectId: { _id: mongoose.Types.ObjectId; name: string; code: string } | null }>(
        'subjectId',
        'name code'
      )
      .populate<{
        teacherId: { _id: mongoose.Types.ObjectId; userId: mongoose.Types.ObjectId } | null;
      }>('teacherId', 'userId')
      .lean()
  ]);

  for (const entry of timetableEntries) {
    timetableByDay[entry.dayOfWeek].push(entry);
  }
  for (const day of DAYS_OF_WEEK) {
    timetableByDay[day].sort((a, b) => a.startMinute - b.startMinute);
  }

  let scheduledDaysCount = 0;
  for (let d = 1; d <= daysInMonth; d += 1) {
    const weekday = JS_DAY_TO_ENUM[new Date(Date.UTC(year, monthNum - 1, d)).getUTCDay()] ?? 'MONDAY';
    if (timetableByDay[weekday].length > 0) {
      scheduledDaysCount += 1;
    }
  }

  const teacherNameMap = await resolveTeacherNameMap(tasks.map((t) => t.teacherId));

  const formattedExams = assessments.map((a) => ({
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

  const formattedTasks = tasks.map((t) => ({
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

  return {
    month: monthKey,
    summary: {
      examsCount: formattedExams.length,
      classworkCount: formattedTasks.filter((t) => t.taskType === 'CLASSWORK').length,
      homeworkCount: formattedTasks.filter((t) => t.taskType === 'HOMEWORK').length,
      scheduledDaysCount
    },
    timetableByDay,
    exams: formattedExams,
    tasks: formattedTasks
  };
}
