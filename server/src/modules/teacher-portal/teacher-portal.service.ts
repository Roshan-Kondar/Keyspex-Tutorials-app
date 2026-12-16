import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { runInTransaction } from '../../config/db.js';
import { assertTeacherAssignmentAccess, assertValidObjectId } from '../../middleware/authorize.js';
import { AppError } from '../../middleware/errorHandler.js';
import {
  ASSESSMENT_STATUSES,
  AssessmentModel,
  type AssessmentStatus,
  type ExamType
} from '../../models/Assessment.js';
import { AttendanceRecordModel } from '../../models/AttendanceRecord.js';
import { BranchModel } from '../../models/Branch.js';
import { ClassBatchModel } from '../../models/ClassBatch.js';
import { DAYS_OF_WEEK, type DayOfWeek } from '../../models/enums.js';
import { GuardianLinkModel } from '../../models/GuardianLink.js';
import { InstituteModel } from '../../models/Institute.js';
import { LectureLogModel, type LectureStatus } from '../../models/LectureLog.js';
import { ParentNotificationModel } from '../../models/ParentNotification.js';
import { StudentModel } from '../../models/Student.js';
import {
  StudentFeedbackModel,
  type FeedbackCategory,
  type FeedbackSentiment,
  type FeedbackVisibility
} from '../../models/StudentFeedback.js';
import { StudentMarkModel } from '../../models/StudentMark.js';
import { StudentNotificationModel } from '../../models/StudentNotification.js';
import { StudyMaterialModel, type MaterialType } from '../../models/StudyMaterial.js';
import { SubjectModel } from '../../models/Subject.js';
import { TeacherProfileModel } from '../../models/TeacherProfile.js';
import { TimetableEntryModel } from '../../models/TimetableEntry.js';
import { UserModel } from '../../models/User.js';
import {
  ALLOWED_MATERIAL_MIME_TYPES,
  resolveStorageProvider
} from '../../services/storage/storage.provider.js';
import type { TeacherAuthContext } from '../../types/express.js';
import { buildPagination, toPaginatedResult } from '../../utils/pagination.js';
import { recordAuditLog } from '../audit/audit.service.js';

export const MAX_TEACHER_MATERIAL_BYTES = 10 * 1024 * 1024; // 10 MB

const JS_DAY_TO_ENUM: DayOfWeek[] = [
  'SUNDAY',
  'MONDAY',
  'TUESDAY',
  'WEDNESDAY',
  'THURSDAY',
  'FRIDAY',
  'SATURDAY'
];

function getTodayDayOfWeek(): DayOfWeek {
  return JS_DAY_TO_ENUM[new Date().getDay()] ?? 'MONDAY';
}

function getTodayDateKey(): string {
  return new Date().toISOString().slice(0, 10);
}

function getCurrentWeekBounds(referenceDateKey?: string): { startKey: string; endKey: string } {
  const base = referenceDateKey ? new Date(`${referenceDateKey}T00:00:00.000Z`) : new Date();
  const utcDay = base.getUTCDay(); // 0=Sun .. 6=Sat
  const diffToMonday = utcDay === 0 ? -6 : 1 - utcDay;
  const monday = new Date(
    Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate() + diffToMonday)
  );
  const sunday = new Date(
    Date.UTC(monday.getUTCFullYear(), monday.getUTCMonth(), monday.getUTCDate() + 6)
  );
  return {
    startKey: monday.toISOString().slice(0, 10),
    endKey: sunday.toISOString().slice(0, 10)
  };
}

function resolveMonthBounds(month?: string) {
  const now = new Date();
  let year = now.getUTCFullYear();
  let monthNum = now.getUTCMonth() + 1;

  if (month && /^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    const [yStr, mStr] = month.split('-');
    year = Number.parseInt(yStr ?? String(year), 10);
    monthNum = Number.parseInt(mStr ?? String(monthNum), 10);
  }

  const monthKey = `${year}-${String(monthNum).padStart(2, '0')}`;
  const lastDay = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
  return {
    monthKey,
    startKey: `${monthKey}-01`,
    endKey: `${monthKey}-${String(lastDay).padStart(2, '0')}`
  };
}

function detectSafeFileMime(buffer: Buffer): string | null {
  if (buffer.byteLength >= 5 && buffer.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'application/pdf';
  }
  if (
    buffer.byteLength >= 3 &&
    buffer[0] === 0xff &&
    buffer[1] === 0xd8 &&
    buffer[2] === 0xff
  ) {
    return 'image/jpeg';
  }
  if (
    buffer.byteLength >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    buffer.byteLength >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return 'image/webp';
  }
  return null;
}

function sanitizeFileName(raw: string): string {
  const base = raw.split(/[/\\]/).pop() ?? 'material';
  const cleaned = base.replace(/[^A-Za-z0-9._-]/g, '_').replace(/_+/g, '_');
  return cleaned.slice(0, 120) || 'material';
}

function pairKey(classBatchId: string, subjectId: string): string {
  return `${classBatchId}:${subjectId}`;
}

async function hydrateAssignments(auth: TeacherAuthContext) {
  const branchIds = Array.from(new Set(auth.assignments.map((a) => a.branchId)));
  const batchIds = Array.from(new Set(auth.assignments.map((a) => a.classBatchId)));
  const subjectIds = Array.from(new Set(auth.assignments.map((a) => a.subjectId)));

  const [branches, batches, subjects] = await Promise.all([
    BranchModel.find({ _id: { $in: branchIds }, instituteId: auth.instituteId })
      .select('name code')
      .lean(),
    ClassBatchModel.find({ _id: { $in: batchIds }, instituteId: auth.instituteId })
      .select('name code academicYear')
      .lean(),
    SubjectModel.find({ _id: { $in: subjectIds }, instituteId: auth.instituteId })
      .select('name code')
      .lean()
  ]);

  const branchMap = new Map(branches.map((b) => [b._id.toString(), b]));
  const batchMap = new Map(batches.map((c) => [c._id.toString(), c]));
  const subjectMap = new Map(subjects.map((s) => [s._id.toString(), s]));

  return auth.assignments.map((a) => {
    const branch = branchMap.get(a.branchId);
    const batch = batchMap.get(a.classBatchId);
    const subject = subjectMap.get(a.subjectId);
    return {
      id: a.assignmentId,
      branchId: a.branchId,
      branchName: branch?.name ?? 'Branch',
      branchCode: branch?.code ?? '',
      classBatchId: a.classBatchId,
      classBatchName: batch?.name ?? 'Class/Batch',
      classBatchCode: batch?.code ?? '',
      subjectId: a.subjectId,
      subjectName: subject?.name ?? 'Subject',
      subjectCode: subject?.code ?? ''
    };
  });
}

function buildAssignmentOrFilter(auth: TeacherAuthContext) {
  if (auth.assignments.length === 0) {
    return null;
  }
  return auth.assignments.map((a) => ({
    classBatchId: new mongoose.Types.ObjectId(a.classBatchId),
    subjectId: new mongoose.Types.ObjectId(a.subjectId)
  }));
}

async function computeLectureStats(auth: TeacherAuthContext) {
  const todayKey = getTodayDateKey();
  const currentMonth = resolveMonthBounds();
  const currentWeek = getCurrentWeekBounds(todayKey);

  const [totalConducted, thisMonthConducted, thisWeekConducted] = await Promise.all([
    LectureLogModel.countDocuments({
      instituteId: auth.instituteId,
      teacherId: auth.teacherId,
      status: 'CONDUCTED'
    }),
    LectureLogModel.countDocuments({
      instituteId: auth.instituteId,
      teacherId: auth.teacherId,
      status: 'CONDUCTED',
      dateKey: { $gte: currentMonth.startKey, $lte: currentMonth.endKey }
    }),
    LectureLogModel.countDocuments({
      instituteId: auth.instituteId,
      teacherId: auth.teacherId,
      status: 'CONDUCTED',
      dateKey: { $gte: currentWeek.startKey, $lte: currentWeek.endKey }
    })
  ]);

  return {
    totalConducted,
    thisMonthConducted,
    thisWeekConducted
  };
}

export async function getTeacherPortalProfile(auth: TeacherAuthContext) {
  const [user, profile, institute, branches, hydratedAssignments] = await Promise.all([
    UserModel.findById(auth.userId).select('name email loginId phone lastLoginAt').lean(),
    TeacherProfileModel.findById(auth.teacherId).select('qualification status').lean(),
    InstituteModel.findById(auth.instituteId)
      .select('name contactEmail contactPhone address currency')
      .lean(),
    BranchModel.find({ _id: { $in: auth.branchIds }, instituteId: auth.instituteId })
      .select('name code address city')
      .lean(),
    hydrateAssignments(auth)
  ]);

  if (!user || !profile || !institute) {
    throw new AppError(404, 'TEACHER_NOT_FOUND', 'Teacher profile not found');
  }

  return {
    teacher: {
      id: auth.teacherId,
      userId: auth.userId,
      name: user.name,
      loginId: user.loginId,
      email: user.email,
      phone: user.phone,
      qualification: profile.qualification,
      status: profile.status,
      lastLoginAt: user.lastLoginAt ? user.lastLoginAt.toISOString() : null
    },
    institute: {
      id: institute._id.toString(),
      name: institute.name,
      contactEmail: institute.contactEmail,
      contactPhone: institute.contactPhone,
      address: institute.address,
      currency: institute.currency
    },
    branches: branches.map((b) => ({
      id: b._id.toString(),
      name: b.name,
      code: b.code,
      address: b.address,
      city: b.city
    })),
    assignments: hydratedAssignments
  };
}

export async function getTeacherPortalHome(auth: TeacherAuthContext) {
  const todayDayOfWeek = getTodayDayOfWeek();
  const todayDateKey = getTodayDateKey();
  const assignedBatchIds = Array.from(new Set(auth.assignments.map((a) => a.classBatchId)));
  const assignedSubjectIds = Array.from(new Set(auth.assignments.map((a) => a.subjectId)));
  const assignmentOr = buildAssignmentOrFilter(auth);

  const [
    profileData,
    lectureStats,
    todayTimetableDocs,
    todayLogs,
    totalStudentsCount,
    recentAssessments,
    recentMaterials
  ] = await Promise.all([
    getTeacherPortalProfile(auth),
    computeLectureStats(auth),
    TimetableEntryModel.find({
      instituteId: auth.instituteId,
      teacherId: auth.teacherId,
      dayOfWeek: todayDayOfWeek,
      status: 'ACTIVE'
    })
      .sort({ startMinute: 1 })
      .populate<{ branchId: { _id: mongoose.Types.ObjectId; name: string } }>('branchId', 'name')
      .populate<{ classBatchId: { _id: mongoose.Types.ObjectId; name: string } }>(
        'classBatchId',
        'name'
      )
      .populate<{ subjectId: { _id: mongoose.Types.ObjectId; name: string; code: string } }>(
        'subjectId',
        'name code'
      )
      .lean(),
    LectureLogModel.find({
      instituteId: auth.instituteId,
      teacherId: auth.teacherId,
      dateKey: todayDateKey,
      status: 'CONDUCTED'
    })
      .select('_id timetableEntryId')
      .lean(),
    assignedBatchIds.length > 0
      ? StudentModel.countDocuments({
          instituteId: auth.instituteId,
          classBatchId: { $in: assignedBatchIds },
          enrollmentStatus: 'ACTIVE'
        })
      : Promise.resolve(0),
    assignmentOr
      ? AssessmentModel.find({
          instituteId: auth.instituteId,
          $or: assignmentOr,
          status: { $ne: 'ARCHIVED' }
        })
          .sort({ examDate: -1, createdAt: -1 })
          .limit(5)
          .populate<{ classBatchId: { _id: mongoose.Types.ObjectId; name: string } }>(
            'classBatchId',
            'name'
          )
          .populate<{ subjectId: { _id: mongoose.Types.ObjectId; name: string; code: string } }>(
            'subjectId',
            'name code'
          )
          .lean()
      : Promise.resolve([]),
    assignmentOr
      ? StudyMaterialModel.find({
          instituteId: auth.instituteId,
          $or: assignmentOr,
          status: 'ACTIVE'
        })
          .sort({ createdAt: -1 })
          .limit(5)
          .populate<{ classBatchId: { _id: mongoose.Types.ObjectId; name: string } }>(
            'classBatchId',
            'name'
          )
          .populate<{ subjectId: { _id: mongoose.Types.ObjectId; name: string; code: string } }>(
            'subjectId',
            'name code'
          )
          .lean()
      : Promise.resolve([])
  ]);

  const loggedSlotMap = new Map<string, string>();
  for (const log of todayLogs) {
    if (log.timetableEntryId) {
      loggedSlotMap.set(log.timetableEntryId.toString(), log._id.toString());
    }
  }

  return {
    teacher: profileData.teacher,
    institute: profileData.institute,
    assignments: profileData.assignments,
    todayDateKey,
    todayDayOfWeek,
    lectureStats,
    metrics: {
      assignedClassesCount: assignedBatchIds.length,
      assignedSubjectsCount: assignedSubjectIds.length,
      totalStudentsCount
    },
    todaySchedule: todayTimetableDocs.map((slot) => {
      const slotId = slot._id.toString();
      const logId = loggedSlotMap.get(slotId) ?? null;
      return {
        id: slotId,
        branchId: slot.branchId?._id ? slot.branchId._id.toString() : String(slot.branchId),
        branchName: slot.branchId?.name ?? 'Branch',
        classBatchId: slot.classBatchId?._id
          ? slot.classBatchId._id.toString()
          : String(slot.classBatchId),
        classBatchName: slot.classBatchId?.name ?? 'Batch',
        subjectId: slot.subjectId?._id ? slot.subjectId._id.toString() : String(slot.subjectId),
        subjectName: slot.subjectId?.name ?? 'Subject',
        subjectCode: slot.subjectId?.code ?? '',
        dayOfWeek: slot.dayOfWeek,
        startTime: slot.startTime,
        endTime: slot.endTime,
        startMinute: slot.startMinute,
        endMinute: slot.endMinute,
        durationMinutes: Math.max(5, slot.endMinute - slot.startMinute),
        room: slot.room,
        periodLabel: slot.periodLabel,
        isLoggedToday: Boolean(logId),
        lectureLogId: logId
      };
    }),
    recentAssessments: recentAssessments.map((a) => ({
      id: a._id.toString(),
      title: a.title,
      examType: a.examType,
      examDate: a.examDate.toISOString(),
      maxMarks: a.maxMarks,
      status: a.status,
      classBatchId: a.classBatchId?._id ? a.classBatchId._id.toString() : String(a.classBatchId),
      classBatchName: a.classBatchId?.name ?? 'Batch',
      subjectId: a.subjectId?._id ? a.subjectId._id.toString() : String(a.subjectId),
      subjectName: a.subjectId?.name ?? 'Subject',
      subjectCode: a.subjectId?.code ?? ''
    })),
    recentMaterials: recentMaterials.map((m) => ({
      id: m._id.toString(),
      title: m.title,
      materialType: m.materialType,
      fileName: m.fileName,
      fileSizeBytes: m.fileSizeBytes,
      classBatchId: m.classBatchId?._id ? m.classBatchId._id.toString() : String(m.classBatchId),
      classBatchName: m.classBatchId?.name ?? 'Batch',
      subjectId: m.subjectId?._id ? m.subjectId._id.toString() : String(m.subjectId),
      subjectName: m.subjectId?.name ?? 'Subject',
      subjectCode: m.subjectId?.code ?? '',
      createdAt: m.createdAt.toISOString()
    }))
  };
}

export async function getTeacherTimetable(
  auth: TeacherAuthContext,
  params: { dayOfWeek?: DayOfWeek; classBatchId?: string; dateKey?: string }
) {
  const filter: Record<string, unknown> = {
    instituteId: auth.instituteId,
    teacherId: auth.teacherId,
    status: 'ACTIVE'
  };
  if (params.dayOfWeek) {
    filter.dayOfWeek = params.dayOfWeek;
  }
  if (params.classBatchId && params.classBatchId !== 'ALL') {
    assertValidObjectId(params.classBatchId, 'classBatchId');
    filter.classBatchId = params.classBatchId;
  }

  const targetDateKey = params.dateKey ?? getTodayDateKey();

  const [entries, logsForDate] = await Promise.all([
    TimetableEntryModel.find(filter)
      .sort({ startMinute: 1 })
      .populate<{ branchId: { _id: mongoose.Types.ObjectId; name: string } }>('branchId', 'name')
      .populate<{ classBatchId: { _id: mongoose.Types.ObjectId; name: string } }>(
        'classBatchId',
        'name'
      )
      .populate<{ subjectId: { _id: mongoose.Types.ObjectId; name: string; code: string } }>(
        'subjectId',
        'name code'
      )
      .lean(),
    LectureLogModel.find({
      instituteId: auth.instituteId,
      teacherId: auth.teacherId,
      dateKey: targetDateKey,
      status: 'CONDUCTED'
    })
      .select('_id timetableEntryId')
      .lean()
  ]);

  const loggedMap = new Map<string, string>();
  for (const log of logsForDate) {
    if (log.timetableEntryId) {
      loggedMap.set(log.timetableEntryId.toString(), log._id.toString());
    }
  }

  const dayOrder = new Map(DAYS_OF_WEEK.map((d, idx) => [d, idx]));
  entries.sort((a, b) => {
    const dayCmp = (dayOrder.get(a.dayOfWeek) ?? 0) - (dayOrder.get(b.dayOfWeek) ?? 0);
    return dayCmp !== 0 ? dayCmp : a.startMinute - b.startMinute;
  });

  return {
    dateKey: targetDateKey,
    items: entries.map((slot) => {
      const slotId = slot._id.toString();
      const logId = loggedMap.get(slotId) ?? null;
      return {
        id: slotId,
        branchId: slot.branchId?._id ? slot.branchId._id.toString() : String(slot.branchId),
        branchName: slot.branchId?.name ?? 'Branch',
        classBatchId: slot.classBatchId?._id
          ? slot.classBatchId._id.toString()
          : String(slot.classBatchId),
        classBatchName: slot.classBatchId?.name ?? 'Batch',
        subjectId: slot.subjectId?._id ? slot.subjectId._id.toString() : String(slot.subjectId),
        subjectName: slot.subjectId?.name ?? 'Subject',
        subjectCode: slot.subjectId?.code ?? '',
        dayOfWeek: slot.dayOfWeek,
        startTime: slot.startTime,
        endTime: slot.endTime,
        startMinute: slot.startMinute,
        endMinute: slot.endMinute,
        durationMinutes: Math.max(5, slot.endMinute - slot.startMinute),
        room: slot.room,
        periodLabel: slot.periodLabel,
        isLoggedForDate: Boolean(logId),
        lectureLogId: logId
      };
    })
  };
}

export async function listTeacherLectures(
  auth: TeacherAuthContext,
  params: {
    month?: string;
    classBatchId?: string;
    subjectId?: string;
    status?: LectureStatus | 'ALL';
    page?: number;
    limit?: number;
  }
) {
  const filter: Record<string, unknown> = {
    instituteId: auth.instituteId,
    teacherId: auth.teacherId
  };

  if (params.classBatchId && params.classBatchId !== 'ALL') {
    assertValidObjectId(params.classBatchId, 'classBatchId');
    filter.classBatchId = params.classBatchId;
  }
  if (params.subjectId && params.subjectId !== 'ALL') {
    assertValidObjectId(params.subjectId, 'subjectId');
    filter.subjectId = params.subjectId;
  }
  if (params.status && params.status !== 'ALL') {
    filter.status = params.status;
  }
  if (params.month) {
    const { startKey, endKey } = resolveMonthBounds(params.month);
    filter.dateKey = { $gte: startKey, $lte: endKey };
  }

  const { page, limit, skip } = buildPagination(params.page, params.limit ?? 30);

  const [items, total, stats, allConductedForBreakdown, hydratedAssignments] = await Promise.all([
    LectureLogModel.find(filter)
      .sort({ dateKey: -1, conductedAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate<{ branchId: { _id: mongoose.Types.ObjectId; name: string } }>('branchId', 'name')
      .populate<{ classBatchId: { _id: mongoose.Types.ObjectId; name: string } }>(
        'classBatchId',
        'name'
      )
      .populate<{ subjectId: { _id: mongoose.Types.ObjectId; name: string; code: string } }>(
        'subjectId',
        'name code'
      )
      .lean(),
    LectureLogModel.countDocuments(filter),
    computeLectureStats(auth),
    LectureLogModel.find({
      instituteId: auth.instituteId,
      teacherId: auth.teacherId,
      status: 'CONDUCTED'
    })
      .select('classBatchId subjectId durationMinutes')
      .lean(),
    hydrateAssignments(auth)
  ]);

  const assignmentMeta = new Map(
    hydratedAssignments.map((a) => [pairKey(a.classBatchId, a.subjectId), a])
  );
  const breakdownMap = new Map<
    string,
    {
      classBatchId: string;
      classBatchName: string;
      subjectId: string;
      subjectName: string;
      subjectCode: string;
      count: number;
      totalMinutes: number;
    }
  >();

  let totalMinutes = 0;
  for (const row of allConductedForBreakdown) {
    totalMinutes += row.durationMinutes ?? 0;
    const bId = row.classBatchId.toString();
    const sId = row.subjectId.toString();
    const key = pairKey(bId, sId);
    const meta = assignmentMeta.get(key);
    const existing = breakdownMap.get(key) ?? {
      classBatchId: bId,
      classBatchName: meta?.classBatchName ?? 'Batch',
      subjectId: sId,
      subjectName: meta?.subjectName ?? 'Subject',
      subjectCode: meta?.subjectCode ?? '',
      count: 0,
      totalMinutes: 0
    };
    existing.count += 1;
    existing.totalMinutes += row.durationMinutes ?? 0;
    breakdownMap.set(key, existing);
  }

  return {
    ...toPaginatedResult(
      items.map((l) => ({
        id: l._id.toString(),
        branchId: l.branchId?._id ? l.branchId._id.toString() : String(l.branchId),
        branchName: l.branchId?.name ?? 'Branch',
        classBatchId: l.classBatchId?._id
          ? l.classBatchId._id.toString()
          : String(l.classBatchId),
        classBatchName: l.classBatchId?.name ?? 'Batch',
        subjectId: l.subjectId?._id ? l.subjectId._id.toString() : String(l.subjectId),
        subjectName: l.subjectId?.name ?? 'Subject',
        subjectCode: l.subjectId?.code ?? '',
        timetableEntryId: l.timetableEntryId ? l.timetableEntryId.toString() : null,
        dateKey: l.dateKey,
        conductedAt: l.conductedAt.toISOString(),
        startTime: l.startTime,
        endTime: l.endTime,
        durationMinutes: l.durationMinutes,
        topicCovered: l.topicCovered,
        notes: l.notes,
        status: l.status
      })),
      total,
      page,
      limit
    ),
    summary: {
      ...stats,
      totalMinutes,
      byBatchSubject: Array.from(breakdownMap.values())
    }
  };
}

export async function createTeacherLectureLog(
  auth: TeacherAuthContext,
  input: {
    classBatchId: string;
    subjectId: string;
    timetableEntryId?: string | null;
    dateKey: string;
    startTime?: string;
    endTime?: string;
    durationMinutes?: number;
    topicCovered: string;
    notes?: string;
  }
) {
  const scope = assertTeacherAssignmentAccess(auth, {
    classBatchId: input.classBatchId,
    subjectId: input.subjectId
  });

  let startTime = input.startTime;
  let endTime = input.endTime;
  let durationMinutes = input.durationMinutes;
  let verifiedTimetableId: mongoose.Types.ObjectId | null = null;

  if (input.timetableEntryId) {
    assertValidObjectId(input.timetableEntryId, 'timetableEntryId');
    const slot = await TimetableEntryModel.findOne({
      _id: input.timetableEntryId,
      instituteId: auth.instituteId,
      teacherId: auth.teacherId,
      status: 'ACTIVE'
    }).lean();

    if (!slot) {
      throw new AppError(
        404,
        'TIMETABLE_SLOT_NOT_FOUND',
        'Timetable slot not found for your account'
      );
    }
    if (
      slot.classBatchId.toString() !== input.classBatchId ||
      slot.subjectId.toString() !== input.subjectId
    ) {
      throw new AppError(
        400,
        'TIMETABLE_SLOT_MISMATCH',
        'Timetable slot does not match the selected class and subject'
      );
    }

    verifiedTimetableId = slot._id;
    startTime = startTime ?? slot.startTime;
    endTime = endTime ?? slot.endTime;
    durationMinutes = durationMinutes ?? Math.max(5, slot.endMinute - slot.startMinute);

    const existing = await LectureLogModel.exists({
      timetableEntryId: slot._id,
      dateKey: input.dateKey,
      status: 'CONDUCTED'
    });
    if (existing) {
      throw new AppError(
        409,
        'LECTURE_ALREADY_LOGGED',
        'This scheduled lecture has already been logged for the selected date'
      );
    }
  }

  const created = await LectureLogModel.create({
    instituteId: auth.instituteId,
    branchId: scope.branchId,
    teacherId: auth.teacherId,
    classBatchId: input.classBatchId,
    subjectId: input.subjectId,
    timetableEntryId: verifiedTimetableId,
    dateKey: input.dateKey,
    conductedAt: new Date(`${input.dateKey}T12:00:00.000Z`),
    startTime,
    endTime,
    durationMinutes: durationMinutes ?? 60,
    topicCovered: input.topicCovered.trim(),
    notes: input.notes?.trim(),
    status: 'CONDUCTED',
    createdByUserId: auth.userId
  });

  await recordAuditLog({
    instituteId: auth.instituteId,
    branchId: scope.branchId,
    actorUserId: auth.userId,
    actorRole: 'TEACHER',
    action: 'LECTURE_LOGGED',
    targetType: 'LectureLog',
    targetId: created._id.toString(),
    metadata: {
      classBatchId: input.classBatchId,
      subjectId: input.subjectId,
      dateKey: input.dateKey
    }
  });

  return {
    id: created._id.toString(),
    branchId: created.branchId.toString(),
    classBatchId: created.classBatchId.toString(),
    subjectId: created.subjectId.toString(),
    timetableEntryId: created.timetableEntryId ? created.timetableEntryId.toString() : null,
    dateKey: created.dateKey,
    conductedAt: created.conductedAt.toISOString(),
    startTime: created.startTime,
    endTime: created.endTime,
    durationMinutes: created.durationMinutes,
    topicCovered: created.topicCovered,
    notes: created.notes,
    status: created.status
  };
}

export async function updateTeacherLectureLog(
  auth: TeacherAuthContext,
  lectureId: string,
  input: {
    topicCovered?: string;
    notes?: string;
    durationMinutes?: number;
    status?: LectureStatus;
  }
) {
  assertValidObjectId(lectureId, 'lectureId');
  const log = await LectureLogModel.findOne({
    _id: lectureId,
    instituteId: auth.instituteId,
    teacherId: auth.teacherId
  });

  if (!log) {
    throw new AppError(404, 'LECTURE_NOT_FOUND', 'Lecture record not found for your account');
  }

  if (input.topicCovered !== undefined) log.topicCovered = input.topicCovered.trim();
  if (input.notes !== undefined) log.notes = input.notes.trim();
  if (input.durationMinutes !== undefined) log.durationMinutes = input.durationMinutes;
  if (input.status !== undefined) log.status = input.status;

  await log.save();

  return {
    id: log._id.toString(),
    topicCovered: log.topicCovered,
    notes: log.notes,
    durationMinutes: log.durationMinutes,
    status: log.status
  };
}

export async function getTeacherBatchSubjectProgress(
  auth: TeacherAuthContext,
  params: { classBatchId: string; subjectId: string; search?: string }
) {
  assertTeacherAssignmentAccess(auth, {
    classBatchId: params.classBatchId,
    subjectId: params.subjectId
  });

  const [batch, subject, students, assessments, lecturesConducted, attendanceRecords] =
    await Promise.all([
      ClassBatchModel.findOne({ _id: params.classBatchId, instituteId: auth.instituteId })
        .select('name code branchId')
        .lean(),
      SubjectModel.findOne({ _id: params.subjectId, instituteId: auth.instituteId })
        .select('name code')
        .lean(),
      StudentModel.find({
        instituteId: auth.instituteId,
        classBatchId: params.classBatchId,
        enrollmentStatus: 'ACTIVE'
      })
        .sort({ fullName: 1 })
        .select('studentCode fullName phone')
        .lean(),
      AssessmentModel.find({
        instituteId: auth.instituteId,
        classBatchId: params.classBatchId,
        subjectId: params.subjectId,
        status: { $ne: 'ARCHIVED' }
      })
        .sort({ examDate: 1, createdAt: 1 })
        .select('title examType examDate maxMarks status')
        .lean(),
      LectureLogModel.countDocuments({
        instituteId: auth.instituteId,
        teacherId: auth.teacherId,
        classBatchId: params.classBatchId,
        subjectId: params.subjectId,
        status: 'CONDUCTED'
      }),
      AttendanceRecordModel.find({
        instituteId: auth.instituteId,
        classBatchId: params.classBatchId
      })
        .select('studentId status')
        .lean()
    ]);

  const publishedAssessments = assessments.filter((a) => a.status === 'PUBLISHED');
  const assessmentIds = publishedAssessments.map((a) => a._id);
  const assessmentMap = new Map(publishedAssessments.map((a) => [a._id.toString(), a]));

  const marks =
    assessmentIds.length > 0
      ? await StudentMarkModel.find({
          instituteId: auth.instituteId,
          assessmentId: { $in: assessmentIds }
        })
          .select('assessmentId studentId obtainedMarks isAbsent')
          .lean()
      : [];

  const marksByStudent = new Map<string, Array<{ assessmentId: string; percent: number; scoreLabel: string }>>();
  for (const m of marks) {
    if (m.isAbsent || m.obtainedMarks === null) continue;
    const assessment = assessmentMap.get(m.assessmentId.toString());
    if (!assessment) continue;
    const pct = Math.round((m.obtainedMarks / assessment.maxMarks) * 100);
    const sid = m.studentId.toString();
    const arr = marksByStudent.get(sid) ?? [];
    arr.push({
      assessmentId: assessment._id.toString(),
      percent: pct,
      scoreLabel: `${m.obtainedMarks}/${assessment.maxMarks}`
    });
    marksByStudent.set(sid, arr);
  }

  const attendanceByStudent = new Map<string, { presentLike: number; total: number }>();
  for (const r of attendanceRecords) {
    const sid = r.studentId.toString();
    const cur = attendanceByStudent.get(sid) ?? { presentLike: 0, total: 0 };
    cur.total += 1;
    if (r.status === 'PRESENT' || r.status === 'LATE' || r.status === 'EXCUSED') {
      cur.presentLike += 1;
    }
    attendanceByStudent.set(sid, cur);
  }

  const searchLower = params.search?.trim().toLowerCase();
  const studentRows = students
    .filter((s) => {
      if (!searchLower) return true;
      return (
        s.fullName.toLowerCase().includes(searchLower) ||
        s.studentCode.toLowerCase().includes(searchLower)
      );
    })
    .map((s) => {
      const sid = s._id.toString();
      const sMarks = marksByStudent.get(sid) ?? [];
      // Order chronologically matching publishedAssessments order
      const ordered = publishedAssessments
        .map((a) => sMarks.find((m) => m.assessmentId === a._id.toString()))
        .filter((x): x is NonNullable<typeof x> => Boolean(x));

      const avgPercent =
        ordered.length > 0
          ? Math.round(ordered.reduce((sum, x) => sum + x.percent, 0) / ordered.length)
          : null;
      const latest = ordered[ordered.length - 1] ?? null;
      const prev = ordered.length >= 2 ? ordered[ordered.length - 2] : null;
      let trendDirection: 'UP' | 'DOWN' | 'FLAT' | 'NONE' = 'NONE';
      if (latest && prev) {
        if (latest.percent - prev.percent >= 3) trendDirection = 'UP';
        else if (prev.percent - latest.percent >= 3) trendDirection = 'DOWN';
        else trendDirection = 'FLAT';
      } else if (latest) {
        trendDirection = 'FLAT';
      }

      const att = attendanceByStudent.get(sid);
      const attendancePct =
        att && att.total > 0 ? Math.round((att.presentLike / att.total) * 100) : null;

      return {
        studentId: sid,
        studentCode: s.studentCode,
        fullName: s.fullName,
        testsAttempted: ordered.length,
        averagePercent: avgPercent,
        latestScore: latest ? latest.scoreLabel : null,
        latestPercent: latest ? latest.percent : null,
        attendancePct,
        trendDirection
      };
    });

  const allPercents = studentRows
    .map((r) => r.averagePercent)
    .filter((p): p is number => p !== null);
  const classAveragePercent =
    allPercents.length > 0
      ? Math.round(allPercents.reduce((sum, p) => sum + p, 0) / allPercents.length)
      : 0;

  return {
    classBatch: {
      id: params.classBatchId,
      name: batch?.name ?? 'Batch',
      code: batch?.code ?? ''
    },
    subject: {
      id: params.subjectId,
      name: subject?.name ?? 'Subject',
      code: subject?.code ?? ''
    },
    summary: {
      studentsCount: students.length,
      assessmentsCount: assessments.length,
      publishedAssessmentsCount: publishedAssessments.length,
      classAveragePercent,
      lecturesConducted
    },
    students: studentRows
  };
}

export async function getTeacherStudentProgressDetail(
  auth: TeacherAuthContext,
  params: { studentId: string; subjectId?: string }
) {
  assertValidObjectId(params.studentId, 'studentId');

  const student = await StudentModel.findOne({
    _id: params.studentId,
    instituteId: auth.instituteId
  })
    .populate<{ branchId: { _id: mongoose.Types.ObjectId; name: string; code: string } }>(
      'branchId',
      'name code'
    )
    .populate<{ classBatchId: { _id: mongoose.Types.ObjectId; name: string; code: string } | null }>(
      'classBatchId',
      'name code'
    )
    .lean();

  if (!student) {
    throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found in your institute');
  }

  const batchId = student.classBatchId?._id ? student.classBatchId._id.toString() : null;
  if (!batchId) {
    throw new AppError(
      403,
      'TEACHER_ASSIGNMENT_DENIED',
      'Student is not enrolled in any of your assigned classes'
    );
  }

  const batchAssignments = auth.assignments.filter((a) => a.classBatchId === batchId);
  if (batchAssignments.length === 0) {
    throw new AppError(
      403,
      'TEACHER_ASSIGNMENT_DENIED',
      'You are not assigned to teach this student’s class/batch'
    );
  }

  let permittedSubjectIds = batchAssignments.map((a) => a.subjectId);
  if (params.subjectId && params.subjectId !== 'ALL') {
    assertTeacherAssignmentAccess(auth, { classBatchId: batchId, subjectId: params.subjectId });
    permittedSubjectIds = [params.subjectId];
  }

  const [assessments, attendanceRecords, feedbackList, subjects] = await Promise.all([
    AssessmentModel.find({
      instituteId: auth.instituteId,
      classBatchId: batchId,
      subjectId: { $in: permittedSubjectIds },
      status: 'PUBLISHED'
    })
      .sort({ examDate: 1, createdAt: 1 })
      .lean(),
    AttendanceRecordModel.find({
      instituteId: auth.instituteId,
      studentId: student._id,
      classBatchId: batchId
    })
      .select('status')
      .lean(),
    StudentFeedbackModel.find({
      instituteId: auth.instituteId,
      studentId: student._id,
      $or: [
        { subjectId: { $in: permittedSubjectIds } },
        { authorUserId: auth.userId }
      ]
    })
      .sort({ publishedAt: -1 })
      .limit(20)
      .lean(),
    SubjectModel.find({ _id: { $in: permittedSubjectIds } }).select('name code').lean()
  ]);

  const subjectMap = new Map(subjects.map((s) => [s._id.toString(), s]));
  const marks =
    assessments.length > 0
      ? await StudentMarkModel.find({
          instituteId: auth.instituteId,
          studentId: student._id,
          assessmentId: { $in: assessments.map((a) => a._id) }
        }).lean()
      : [];

  const markMap = new Map(marks.map((m) => [m.assessmentId.toString(), m]));

  const examHistory = assessments
    .map((a) => {
      const m = markMap.get(a._id.toString());
      if (!m) return null;
      const subj = subjectMap.get(a.subjectId.toString());
      const percent =
        !m.isAbsent && m.obtainedMarks !== null
          ? Math.round((m.obtainedMarks / a.maxMarks) * 100)
          : null;
      return {
        assessmentId: a._id.toString(),
        title: a.title,
        examType: a.examType,
        examDate: a.examDate.toISOString(),
        subjectId: a.subjectId.toString(),
        subjectName: subj?.name ?? 'Subject',
        subjectCode: subj?.code ?? '',
        maxMarks: a.maxMarks,
        passingMarks: a.passingMarks ?? null,
        obtainedMarks: m.obtainedMarks,
        isAbsent: m.isAbsent,
        percent,
        remarks: m.remarks
      };
    })
    .filter((x): x is NonNullable<typeof x> => Boolean(x));

  const gradedPercents = examHistory
    .map((e) => e.percent)
    .filter((p): p is number => p !== null);
  const averagePercent =
    gradedPercents.length > 0
      ? Math.round(gradedPercents.reduce((s, p) => s + p, 0) / gradedPercents.length)
      : 0;

  let present = 0;
  let absent = 0;
  let late = 0;
  let excused = 0;
  for (const r of attendanceRecords) {
    if (r.status === 'PRESENT') present += 1;
    else if (r.status === 'ABSENT') absent += 1;
    else if (r.status === 'LATE') late += 1;
    else if (r.status === 'EXCUSED') excused += 1;
  }
  const totalMarked = attendanceRecords.length;
  const attendancePct =
    totalMarked > 0 ? Math.round(((present + late + excused) / totalMarked) * 100) : 0;

  return {
    student: {
      id: student._id.toString(),
      studentCode: student.studentCode,
      fullName: student.fullName,
      enrollmentStatus: student.enrollmentStatus,
      branchName: student.branchId?.name ?? 'Branch',
      classBatchId: batchId,
      classBatchName: student.classBatchId?.name ?? 'Batch'
    },
    subjects: subjects.map((s) => ({ id: s._id.toString(), name: s.name, code: s.code })),
    summary: {
      totalTests: examHistory.length,
      attendedTests: gradedPercents.length,
      averagePercent,
      highestPercent: gradedPercents.length > 0 ? Math.max(...gradedPercents) : 0,
      attendance: {
        present,
        absent,
        late,
        excused,
        totalMarked,
        attendancePct
      }
    },
    exams: [...examHistory].reverse(),
    trend: examHistory
      .filter((e) => e.percent !== null)
      .map((e) => ({
        assessmentId: e.assessmentId,
        title: e.title,
        examDate: e.examDate,
        subjectName: e.subjectName,
        percent: e.percent!,
        obtainedMarks: e.obtainedMarks ?? 0,
        maxMarks: e.maxMarks
      })),
    feedback: feedbackList.map((f) => ({
      id: f._id.toString(),
      category: f.category,
      sentiment: f.sentiment,
      title: f.title,
      comment: f.comment,
      visibility: f.visibility,
      subjectName: f.subjectId ? subjectMap.get(f.subjectId.toString())?.name ?? null : null,
      publishedAt: f.publishedAt.toISOString()
    }))
  };
}

export async function createTeacherStudentFeedback(
  auth: TeacherAuthContext,
  studentId: string,
  input: {
    subjectId?: string;
    category: FeedbackCategory;
    sentiment: FeedbackSentiment;
    title: string;
    comment: string;
    visibility: FeedbackVisibility;
    periodLabel?: string;
    ratings?: { discipline?: number; participation?: number; homework?: number };
  }
) {
  assertValidObjectId(studentId, 'studentId');
  const student = await StudentModel.findOne({
    _id: studentId,
    instituteId: auth.instituteId
  })
    .select('_id branchId classBatchId fullName enrollmentStatus')
    .lean();

  if (!student || !student.classBatchId) {
    throw new AppError(404, 'STUDENT_NOT_FOUND', 'Student not found in an active batch');
  }

  const batchId = student.classBatchId.toString();
  if (input.subjectId) {
    assertTeacherAssignmentAccess(auth, { classBatchId: batchId, subjectId: input.subjectId });
  } else if (!auth.assignments.some((a) => a.classBatchId === batchId)) {
    throw new AppError(
      403,
      'TEACHER_ASSIGNMENT_DENIED',
      'You are not assigned to teach this student’s batch'
    );
  }

  const created = await StudentFeedbackModel.create({
    instituteId: auth.instituteId,
    branchId: student.branchId,
    studentId: student._id,
    classBatchId: student.classBatchId,
    subjectId: input.subjectId ? new mongoose.Types.ObjectId(input.subjectId) : null,
    teacherId: auth.teacherId,
    authorUserId: auth.userId,
    authorRole: 'TEACHER',
    periodLabel: input.periodLabel?.trim(),
    category: input.category,
    sentiment: input.sentiment,
    ratings: input.ratings,
    title: input.title.trim(),
    comment: input.comment.trim(),
    visibility: input.visibility,
    publishedAt: new Date()
  });

  const guardianLinks = await GuardianLinkModel.find({
    instituteId: auth.instituteId,
    studentId: student._id,
    status: 'ACTIVE'
  })
    .select('parentUserId')
    .lean();

  if (guardianLinks.length > 0) {
    await ParentNotificationModel.insertMany(
      guardianLinks.map((g) => ({
        instituteId: auth.instituteId,
        branchId: student.branchId,
        parentUserId: g.parentUserId,
        studentId: student._id,
        type: 'FEEDBACK_ADDED' as const,
        title: `Teacher Review: ${created.title}`,
        body: `${auth.name} added feedback for ${student.fullName}.`,
        referenceType: 'FEEDBACK' as const,
        referenceId: created._id.toString()
      }))
    );
  }

  return {
    id: created._id.toString(),
    title: created.title,
    comment: created.comment,
    category: created.category,
    sentiment: created.sentiment,
    visibility: created.visibility,
    publishedAt: created.publishedAt.toISOString()
  };
}

export async function listTeacherAssessments(
  auth: TeacherAuthContext,
  params: {
    classBatchId?: string;
    subjectId?: string;
    examType?: ExamType | 'ALL';
    status?: AssessmentStatus | 'ALL';
    page?: number;
    limit?: number;
  }
) {
  const assignmentOr = buildAssignmentOrFilter(auth);
  if (!assignmentOr) {
    return toPaginatedResult([], 0, 1, params.limit ?? 20);
  }

  if (params.classBatchId && params.subjectId && params.classBatchId !== 'ALL' && params.subjectId !== 'ALL') {
    assertTeacherAssignmentAccess(auth, {
      classBatchId: params.classBatchId,
      subjectId: params.subjectId
    });
  }

  const filter: Record<string, unknown> = {
    instituteId: auth.instituteId,
    $or: assignmentOr
  };
  if (params.classBatchId && params.classBatchId !== 'ALL') {
    assertValidObjectId(params.classBatchId, 'classBatchId');
    filter.classBatchId = params.classBatchId;
  }
  if (params.subjectId && params.subjectId !== 'ALL') {
    assertValidObjectId(params.subjectId, 'subjectId');
    filter.subjectId = params.subjectId;
  }
  if (params.examType && params.examType !== 'ALL') {
    filter.examType = params.examType;
  }
  if (params.status && params.status !== 'ALL') {
    filter.status = params.status;
  } else {
    filter.status = { $ne: 'ARCHIVED' };
  }

  const { page, limit, skip } = buildPagination(params.page, params.limit ?? 20);
  const [items, total] = await Promise.all([
    AssessmentModel.find(filter)
      .sort({ examDate: -1, createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate<{ classBatchId: { _id: mongoose.Types.ObjectId; name: string } }>(
        'classBatchId',
        'name'
      )
      .populate<{ subjectId: { _id: mongoose.Types.ObjectId; name: string; code: string } }>(
        'subjectId',
        'name code'
      )
      .lean(),
    AssessmentModel.countDocuments(filter)
  ]);

  const assessmentIds = items.map((a) => a._id);
  const batchIds = Array.from(
    new Set(items.map((a) => (a.classBatchId?._id ? a.classBatchId._id.toString() : String(a.classBatchId))))
  );

  const [marks, studentCounts] = await Promise.all([
    assessmentIds.length > 0
      ? StudentMarkModel.find({
          instituteId: auth.instituteId,
          assessmentId: { $in: assessmentIds }
        })
          .select('assessmentId obtainedMarks isAbsent')
          .lean()
      : Promise.resolve([]),
    batchIds.length > 0
      ? StudentModel.aggregate<{ _id: mongoose.Types.ObjectId; count: number }>([
          {
            $match: {
              instituteId: new mongoose.Types.ObjectId(auth.instituteId),
              classBatchId: { $in: batchIds.map((id) => new mongoose.Types.ObjectId(id)) },
              enrollmentStatus: 'ACTIVE'
            }
          },
          { $group: { _id: '$classBatchId', count: { $sum: 1 } } }
        ])
      : Promise.resolve([])
  ]);

  const countByBatch = new Map(studentCounts.map((c) => [c._id.toString(), c.count]));
  const marksByAssessment = new Map<string, typeof marks>();
  for (const m of marks) {
    const key = m.assessmentId.toString();
    const list = marksByAssessment.get(key) ?? [];
    list.push(m);
    marksByAssessment.set(key, list);
  }

  return toPaginatedResult(
    items.map((a) => {
      const aId = a._id.toString();
      const bId = a.classBatchId?._id ? a.classBatchId._id.toString() : String(a.classBatchId);
      const aMarks = marksByAssessment.get(aId) ?? [];
      const numeric = aMarks.filter((m) => !m.isAbsent && m.obtainedMarks !== null);
      const avgPct =
        numeric.length > 0
          ? Math.round(
              numeric.reduce((s, m) => s + ((m.obtainedMarks ?? 0) / a.maxMarks) * 100, 0) /
                numeric.length
            )
          : null;
      return {
        id: aId,
        title: a.title,
        examType: a.examType,
        examDate: a.examDate.toISOString(),
        maxMarks: a.maxMarks,
        passingMarks: a.passingMarks ?? null,
        remarks: a.remarks,
        status: a.status,
        classBatchId: bId,
        classBatchName: a.classBatchId?.name ?? 'Batch',
        subjectId: a.subjectId?._id ? a.subjectId._id.toString() : String(a.subjectId),
        subjectName: a.subjectId?.name ?? 'Subject',
        subjectCode: a.subjectId?.code ?? '',
        gradedCount: aMarks.length,
        totalStudentsCount: countByBatch.get(bId) ?? 0,
        averagePercent: avgPct
      };
    }),
    total,
    page,
    limit
  );
}

export async function createTeacherAssessment(
  auth: TeacherAuthContext,
  input: {
    classBatchId: string;
    subjectId: string;
    title: string;
    examType: ExamType;
    examDate: Date;
    maxMarks: number;
    passingMarks?: number;
    remarks?: string;
    status?: AssessmentStatus;
  }
) {
  const scope = assertTeacherAssignmentAccess(auth, {
    classBatchId: input.classBatchId,
    subjectId: input.subjectId
  });

  if (input.passingMarks !== undefined && input.passingMarks > input.maxMarks) {
    throw new AppError(400, 'INVALID_PASSING_MARKS', 'Passing marks cannot exceed max marks');
  }

  const created = await AssessmentModel.create({
    instituteId: auth.instituteId,
    branchId: scope.branchId,
    classBatchId: input.classBatchId,
    subjectId: input.subjectId,
    teacherId: auth.teacherId,
    title: input.title.trim(),
    examType: input.examType,
    examDate: input.examDate,
    maxMarks: input.maxMarks,
    passingMarks: input.passingMarks,
    remarks: input.remarks?.trim(),
    status: input.status ?? 'DRAFT',
    createdByUserId: auth.userId
  });

  await recordAuditLog({
    instituteId: auth.instituteId,
    branchId: scope.branchId,
    actorUserId: auth.userId,
    actorRole: 'TEACHER',
    action: 'ASSESSMENT_CREATED',
    targetType: 'Assessment',
    targetId: created._id.toString(),
    metadata: {
      classBatchId: input.classBatchId,
      subjectId: input.subjectId,
      maxMarks: input.maxMarks
    }
  });

  return {
    id: created._id.toString(),
    branchId: created.branchId.toString(),
    classBatchId: created.classBatchId.toString(),
    subjectId: created.subjectId.toString(),
    title: created.title,
    examType: created.examType,
    examDate: created.examDate.toISOString(),
    maxMarks: created.maxMarks,
    passingMarks: created.passingMarks ?? null,
    remarks: created.remarks,
    status: created.status
  };
}

export async function getTeacherAssessmentDetail(auth: TeacherAuthContext, assessmentId: string) {
  assertValidObjectId(assessmentId, 'assessmentId');

  const assessment = await AssessmentModel.findOne({
    _id: assessmentId,
    instituteId: auth.instituteId
  })
    .populate<{ classBatchId: { _id: mongoose.Types.ObjectId; name: string; code: string } }>(
      'classBatchId',
      'name code'
    )
    .populate<{ subjectId: { _id: mongoose.Types.ObjectId; name: string; code: string } }>(
      'subjectId',
      'name code'
    )
    .lean();

  if (!assessment) {
    throw new AppError(404, 'ASSESSMENT_NOT_FOUND', 'Assessment not found in your institute');
  }

  const classBatchId = assessment.classBatchId?._id
    ? assessment.classBatchId._id.toString()
    : String(assessment.classBatchId);
  const subjectId = assessment.subjectId?._id
    ? assessment.subjectId._id.toString()
    : String(assessment.subjectId);

  assertTeacherAssignmentAccess(auth, { classBatchId, subjectId });

  const [students, existingMarks] = await Promise.all([
    StudentModel.find({
      instituteId: auth.instituteId,
      classBatchId,
      enrollmentStatus: 'ACTIVE'
    })
      .sort({ fullName: 1 })
      .select('studentCode fullName')
      .lean(),
    StudentMarkModel.find({
      instituteId: auth.instituteId,
      assessmentId: assessment._id
    }).lean()
  ]);

  const markMap = new Map(existingMarks.map((m) => [m.studentId.toString(), m]));

  return {
    assessment: {
      id: assessment._id.toString(),
      branchId: assessment.branchId.toString(),
      classBatchId,
      classBatchName: assessment.classBatchId?.name ?? 'Batch',
      subjectId,
      subjectName: assessment.subjectId?.name ?? 'Subject',
      subjectCode: assessment.subjectId?.code ?? '',
      title: assessment.title,
      examType: assessment.examType,
      examDate: assessment.examDate.toISOString(),
      maxMarks: assessment.maxMarks,
      passingMarks: assessment.passingMarks ?? null,
      remarks: assessment.remarks,
      status: assessment.status
    },
    roster: students.map((s) => {
      const m = markMap.get(s._id.toString());
      return {
        studentId: s._id.toString(),
        studentCode: s.studentCode,
        fullName: s.fullName,
        obtainedMarks: m ? m.obtainedMarks : null,
        isAbsent: m ? m.isAbsent : false,
        remarks: m?.remarks ?? ''
      };
    })
  };
}

export async function saveTeacherAssessmentMarks(
  auth: TeacherAuthContext,
  assessmentId: string,
  input: {
    status?: AssessmentStatus;
    entries: Array<{
      studentId: string;
      obtainedMarks: number | null;
      isAbsent: boolean;
      remarks?: string;
    }>;
  }
) {
  assertValidObjectId(assessmentId, 'assessmentId');

  const assessment = await AssessmentModel.findOne({
    _id: assessmentId,
    instituteId: auth.instituteId
  });
  if (!assessment) {
    throw new AppError(404, 'ASSESSMENT_NOT_FOUND', 'Assessment not found in your institute');
  }

  const classBatchId = assessment.classBatchId.toString();
  const subjectId = assessment.subjectId.toString();
  assertTeacherAssignmentAccess(auth, { classBatchId, subjectId });

  for (const entry of input.entries) {
    assertValidObjectId(entry.studentId, 'studentId');
    if (!entry.isAbsent) {
      if (
        entry.obtainedMarks === null ||
        Number.isNaN(entry.obtainedMarks) ||
        entry.obtainedMarks < 0 ||
        entry.obtainedMarks > assessment.maxMarks
      ) {
        throw new AppError(
          400,
          'INVALID_MARKS',
          `Obtained marks must be between 0 and ${assessment.maxMarks} unless marked absent`
        );
      }
    }
  }

  const entryIds = Array.from(new Set(input.entries.map((e) => e.studentId)));
  const validStudents = await StudentModel.find({
    _id: { $in: entryIds },
    instituteId: auth.instituteId,
    classBatchId: assessment.classBatchId
  })
    .select('_id fullName')
    .lean();

  if (validStudents.length !== entryIds.length) {
    throw new AppError(
      400,
      'STUDENT_NOT_IN_BATCH',
      'One or more students do not belong to the assessment class/batch'
    );
  }

  const subjectDoc = await SubjectModel.findById(assessment.subjectId).select('name').lean();
  const nextStatus = input.status ?? assessment.status;
  if (!ASSESSMENT_STATUSES.includes(nextStatus)) {
    throw new AppError(400, 'INVALID_STATUS', 'Invalid assessment status');
  }

  await runInTransaction(async (session) => {
    for (const entry of input.entries) {
      await StudentMarkModel.findOneAndUpdate(
        {
          assessmentId: assessment._id,
          studentId: entry.studentId
        },
        {
          $set: {
            instituteId: auth.instituteId,
            branchId: assessment.branchId,
            obtainedMarks: entry.isAbsent ? null : entry.obtainedMarks,
            isAbsent: entry.isAbsent,
            remarks: entry.remarks?.trim() || undefined,
            gradedByUserId: auth.userId
          }
        },
        { upsert: true, session: session ?? undefined }
      );
    }

    if (input.status && input.status !== assessment.status) {
      assessment.status = input.status;
      await assessment.save(session ? { session } : undefined);
    }

    if (nextStatus === 'PUBLISHED' && entryIds.length > 0) {
      const [existingStudentNotifs, guardianLinks, existingParentNotifs] = await Promise.all([
        StudentNotificationModel.find({
          instituteId: auth.instituteId,
          referenceType: 'ASSESSMENT',
          referenceId: assessment._id.toString(),
          studentId: { $in: entryIds }
        })
          .select('studentId')
          .session(session ?? null)
          .lean(),
        GuardianLinkModel.find({
          instituteId: auth.instituteId,
          studentId: { $in: entryIds },
          status: 'ACTIVE'
        })
          .select('parentUserId studentId')
          .session(session ?? null)
          .lean(),
        ParentNotificationModel.find({
          instituteId: auth.instituteId,
          referenceType: 'ASSESSMENT',
          referenceId: assessment._id.toString(),
          studentId: { $in: entryIds }
        })
          .select('parentUserId studentId')
          .session(session ?? null)
          .lean()
      ]);

      const notifiedStudents = new Set(existingStudentNotifs.map((n) => n.studentId.toString()));
      const studentNotifsToInsert = entryIds
        .filter((sid) => !notifiedStudents.has(sid))
        .map((sid) => ({
          instituteId: auth.instituteId,
          branchId: assessment.branchId,
          studentId: sid,
          type: 'MARKS_PUBLISHED' as const,
          title: `Marks Published: ${assessment.title}`,
          body: `${subjectDoc?.name ?? 'Subject'} test scores have been updated by ${auth.name}.`,
          referenceType: 'ASSESSMENT' as const,
          referenceId: assessment._id.toString()
        }));

      if (studentNotifsToInsert.length > 0) {
        await StudentNotificationModel.insertMany(
          studentNotifsToInsert,
          session ? { session } : {}
        );
      }

      const notifiedParents = new Set(
        existingParentNotifs.map((n) => `${n.parentUserId.toString()}:${n.studentId.toString()}`)
      );
      const studentNameMap = new Map(validStudents.map((s) => [s._id.toString(), s.fullName]));
      const parentNotifsToInsert = guardianLinks
        .filter(
          (g) => !notifiedParents.has(`${g.parentUserId.toString()}:${g.studentId.toString()}`)
        )
        .map((g) => ({
          instituteId: auth.instituteId,
          branchId: assessment.branchId,
          parentUserId: g.parentUserId,
          studentId: g.studentId,
          type: 'MARKS_PUBLISHED' as const,
          title: `Marks Published: ${assessment.title}`,
          body: `${subjectDoc?.name ?? 'Subject'} scores updated for ${
            studentNameMap.get(g.studentId.toString()) ?? 'your child'
          }.`,
          referenceType: 'ASSESSMENT' as const,
          referenceId: assessment._id.toString()
        }));

      if (parentNotifsToInsert.length > 0) {
        await ParentNotificationModel.insertMany(
          parentNotifsToInsert,
          session ? { session } : {}
        );
      }
    }

    await recordAuditLog({
      instituteId: auth.instituteId,
      branchId: assessment.branchId.toString(),
      actorUserId: auth.userId,
      actorRole: 'TEACHER',
      action: 'ASSESSMENT_MARKS_SAVED',
      targetType: 'Assessment',
      targetId: assessment._id.toString(),
      metadata: {
        entriesCount: input.entries.length,
        status: nextStatus
      },
      session
    });
  });

  return getTeacherAssessmentDetail(auth, assessmentId);
}

export async function listTeacherMaterials(
  auth: TeacherAuthContext,
  params: {
    classBatchId?: string;
    subjectId?: string;
    materialType?: MaterialType | 'ALL';
    search?: string;
    page?: number;
    limit?: number;
  }
) {
  const assignmentOr = buildAssignmentOrFilter(auth);
  if (!assignmentOr) {
    return toPaginatedResult([], 0, 1, params.limit ?? 20);
  }

  if (params.classBatchId && params.subjectId && params.classBatchId !== 'ALL' && params.subjectId !== 'ALL') {
    assertTeacherAssignmentAccess(auth, {
      classBatchId: params.classBatchId,
      subjectId: params.subjectId
    });
  }

  const filter: Record<string, unknown> = {
    instituteId: auth.instituteId,
    $or: assignmentOr,
    status: 'ACTIVE'
  };
  if (params.classBatchId && params.classBatchId !== 'ALL') {
    assertValidObjectId(params.classBatchId, 'classBatchId');
    filter.classBatchId = params.classBatchId;
  }
  if (params.subjectId && params.subjectId !== 'ALL') {
    assertValidObjectId(params.subjectId, 'subjectId');
    filter.subjectId = params.subjectId;
  }
  if (params.materialType && params.materialType !== 'ALL') {
    filter.materialType = params.materialType;
  }
  if (params.search?.trim()) {
    const safeRegex = new RegExp(params.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$and = [{ $or: [{ title: safeRegex }, { description: safeRegex }] }];
  }

  const { page, limit, skip } = buildPagination(params.page, params.limit ?? 20);
  const [items, total] = await Promise.all([
    StudyMaterialModel.find(filter)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate<{ classBatchId: { _id: mongoose.Types.ObjectId; name: string } }>(
        'classBatchId',
        'name'
      )
      .populate<{ subjectId: { _id: mongoose.Types.ObjectId; name: string; code: string } }>(
        'subjectId',
        'name code'
      )
      .populate<{ uploadedByUserId: { name: string } }>('uploadedByUserId', 'name')
      .lean(),
    StudyMaterialModel.countDocuments(filter)
  ]);

  return toPaginatedResult(
    items.map((m) => ({
      id: m._id.toString(),
      title: m.title,
      description: m.description,
      materialType: m.materialType,
      classBatchId: m.classBatchId?._id ? m.classBatchId._id.toString() : String(m.classBatchId),
      classBatchName: m.classBatchId?.name ?? 'Batch',
      subjectId: m.subjectId?._id ? m.subjectId._id.toString() : String(m.subjectId),
      subjectName: m.subjectId?.name ?? 'Subject',
      subjectCode: m.subjectId?.code ?? '',
      teacherName: m.uploadedByUserId?.name ?? auth.name,
      externalUrl: m.externalUrl,
      fileName: m.fileName,
      mimeType: m.mimeType,
      fileSizeBytes: m.fileSizeBytes,
      contentText: m.contentText,
      downloadable: Boolean(m.storageKey),
      createdAt: m.createdAt.toISOString()
    })),
    total,
    page,
    limit
  );
}

export async function uploadTeacherMaterial(
  auth: TeacherAuthContext,
  input: {
    classBatchId: string;
    subjectId: string;
    title: string;
    description?: string;
    materialType: MaterialType;
    externalUrl?: string;
    contentText?: string;
    file?: {
      buffer: Buffer;
      originalname: string;
      mimetype: string;
      size: number;
    };
  }
) {
  const scope = assertTeacherAssignmentAccess(auth, {
    classBatchId: input.classBatchId,
    subjectId: input.subjectId
  });

  let storageKey: string | undefined;
  let fileName: string | undefined;
  let mimeType: string | undefined;
  let fileSizeBytes: number | undefined;
  let externalUrl: string | undefined;
  let contentText: string | undefined;

  if (input.materialType === 'PDF' || input.materialType === 'IMAGE') {
    if (!input.file || input.file.buffer.byteLength === 0) {
      throw new AppError(400, 'FILE_REQUIRED', `A file upload is required for ${input.materialType}`);
    }
    if (input.file.buffer.byteLength > MAX_TEACHER_MATERIAL_BYTES) {
      throw new AppError(413, 'FILE_TOO_LARGE', 'File exceeds the maximum 10 MB per-file limit');
    }

    const detectedMime = detectSafeFileMime(input.file.buffer);
    if (!detectedMime || !ALLOWED_MATERIAL_MIME_TYPES.has(detectedMime)) {
      throw new AppError(
        400,
        'UNSUPPORTED_FILE_TYPE',
        'Only valid PDF, JPEG, PNG, and WEBP files are allowed'
      );
    }
    if (input.materialType === 'PDF' && detectedMime !== 'application/pdf') {
      throw new AppError(400, 'INVALID_PDF_FILE', 'Uploaded file is not a valid PDF document');
    }
    if (input.materialType === 'IMAGE' && !detectedMime.startsWith('image/')) {
      throw new AppError(
        400,
        'INVALID_IMAGE_FILE',
        'Uploaded file is not a valid JPEG, PNG, or WEBP image'
      );
    }

    const safeOriginal = sanitizeFileName(input.file.originalname);
    const key = `institutes/${auth.instituteId}/materials/${input.classBatchId}/${input.subjectId}/${crypto.randomUUID()}-${safeOriginal}`;
    const stored = await resolveStorageProvider().putObject({
      key,
      buffer: input.file.buffer,
      mimeType: detectedMime
    });

    storageKey = stored.key;
    fileName = safeOriginal;
    mimeType = detectedMime;
    fileSizeBytes = stored.sizeBytes;
  } else if (input.materialType === 'LINK') {
    const rawUrl = input.externalUrl?.trim();
    if (!rawUrl || !/^https?:\/\/.+/i.test(rawUrl)) {
      throw new AppError(400, 'INVALID_URL', 'A valid http:// or https:// URL is required');
    }
    externalUrl = rawUrl;
  } else if (input.materialType === 'NOTE') {
    const text = input.contentText?.trim();
    if (!text) {
      throw new AppError(400, 'NOTE_CONTENT_REQUIRED', 'Note content text is required');
    }
    contentText = text;
  }

  const [material, subjectDoc, activeStudents] = await Promise.all([
    StudyMaterialModel.create({
      instituteId: auth.instituteId,
      branchId: scope.branchId,
      classBatchId: input.classBatchId,
      subjectId: input.subjectId,
      teacherId: auth.teacherId,
      uploadedByUserId: auth.userId,
      title: input.title.trim(),
      description: input.description?.trim(),
      materialType: input.materialType,
      externalUrl,
      storageKey,
      fileName,
      mimeType,
      fileSizeBytes,
      contentText,
      status: 'ACTIVE'
    }),
    SubjectModel.findById(input.subjectId).select('name code').lean(),
    StudentModel.find({
      instituteId: auth.instituteId,
      classBatchId: input.classBatchId,
      enrollmentStatus: 'ACTIVE'
    })
      .select('_id')
      .lean()
  ]);

  // Notes/materials notify STUDENTS only — never ParentNotificationModel.
  if (activeStudents.length > 0) {
    await StudentNotificationModel.insertMany(
      activeStudents.map((s) => ({
        instituteId: auth.instituteId,
        branchId: scope.branchId,
        studentId: s._id,
        type: 'NOTE_ADDED' as const,
        title: `New ${subjectDoc?.name ?? 'Subject'} Material`,
        body: `${input.title.trim()} uploaded by ${auth.name}.`,
        referenceType: 'STUDY_MATERIAL' as const,
        referenceId: material._id.toString()
      }))
    );
  }

  await recordAuditLog({
    instituteId: auth.instituteId,
    branchId: scope.branchId,
    actorUserId: auth.userId,
    actorRole: 'TEACHER',
    action: 'STUDY_MATERIAL_UPLOADED',
    targetType: 'StudyMaterial',
    targetId: material._id.toString(),
    metadata: {
      materialType: input.materialType,
      classBatchId: input.classBatchId,
      subjectId: input.subjectId,
      fileSizeBytes
    }
  });

  return {
    id: material._id.toString(),
    title: material.title,
    description: material.description,
    materialType: material.materialType,
    classBatchId: material.classBatchId.toString(),
    subjectId: material.subjectId.toString(),
    subjectName: subjectDoc?.name ?? 'Subject',
    subjectCode: subjectDoc?.code ?? '',
    externalUrl: material.externalUrl,
    fileName: material.fileName,
    mimeType: material.mimeType,
    fileSizeBytes: material.fileSizeBytes,
    contentText: material.contentText,
    downloadable: Boolean(material.storageKey),
    createdAt: material.createdAt.toISOString()
  };
}

export async function downloadTeacherMaterial(auth: TeacherAuthContext, materialId: string) {
  assertValidObjectId(materialId, 'materialId');
  const material = await StudyMaterialModel.findOne({
    _id: materialId,
    instituteId: auth.instituteId,
    status: 'ACTIVE'
  }).lean();

  if (!material) {
    throw new AppError(404, 'MATERIAL_NOT_FOUND', 'Study material not found');
  }

  assertTeacherAssignmentAccess(auth, {
    classBatchId: material.classBatchId.toString(),
    subjectId: material.subjectId.toString()
  });

  if (!material.storageKey) {
    throw new AppError(400, 'MATERIAL_NOT_FILE', 'This study material does not have a downloadable file');
  }

  const obj = await resolveStorageProvider().getObjectStream(material.storageKey);
  return {
    stream: obj.stream,
    sizeBytes: obj.sizeBytes,
    fileName: material.fileName ?? 'material',
    mimeType: material.mimeType ?? 'application/octet-stream'
  };
}

export async function archiveTeacherMaterial(auth: TeacherAuthContext, materialId: string) {
  assertValidObjectId(materialId, 'materialId');
  const material = await StudyMaterialModel.findOne({
    _id: materialId,
    instituteId: auth.instituteId,
    status: 'ACTIVE'
  });

  if (!material) {
    throw new AppError(404, 'MATERIAL_NOT_FOUND', 'Study material not found');
  }

  assertTeacherAssignmentAccess(auth, {
    classBatchId: material.classBatchId.toString(),
    subjectId: material.subjectId.toString()
  });

  material.status = 'ARCHIVED';
  await material.save();

  await recordAuditLog({
    instituteId: auth.instituteId,
    branchId: material.branchId.toString(),
    actorUserId: auth.userId,
    actorRole: 'TEACHER',
    action: 'STUDY_MATERIAL_ARCHIVED',
    targetType: 'StudyMaterial',
    targetId: material._id.toString()
  });

  return { id: material._id.toString(), status: 'ARCHIVED' as const };
}
