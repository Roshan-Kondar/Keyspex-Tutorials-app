import { parse as parseCsvSync } from 'csv-parse/sync';
import type mongoose from 'mongoose';
import { runInTransaction } from '../../config/db.js';
import { assertInstituteBranch, assertValidObjectId } from '../../middleware/authorize.js';
import { AppError } from '../../middleware/errorHandler.js';
import { ClassBatchModel } from '../../models/ClassBatch.js';
import { DAYS_OF_WEEK, type DayOfWeek } from '../../models/enums.js';
import { SubjectModel } from '../../models/Subject.js';
import { TeacherProfileModel } from '../../models/TeacherProfile.js';
import { TimetableEntryModel } from '../../models/TimetableEntry.js';
import { UserModel } from '../../models/User.js';
import { recordAuditLog } from '../audit/audit.service.js';

export interface CreateTimetableInput {
  instituteId: string;
  actorUserId: string;
  branchId: string;
  classBatchId: string;
  subjectId: string;
  teacherId: string;
  dayOfWeek: DayOfWeek;
  specificDate?: Date;
  startTime: string;
  endTime: string;
  room?: string;
  periodLabel: string;
  effectiveFrom: Date;
  effectiveTo?: Date;
}

export interface TimetableConflictDetail {
  type: 'TEACHER_CONFLICT' | 'CLASS_BATCH_CONFLICT' | 'ROOM_CONFLICT';
  conflictingEntryId: string;
  dayOfWeek: DayOfWeek;
  startTime: string;
  endTime: string;
  message: string;
}

export function parseTimeToMinutes(hhmm: string): number {
  const match = /^(\d{2}):(\d{2})$/.exec(hhmm.trim());
  if (!match) {
    throw new AppError(400, 'INVALID_TIME_FORMAT', `Time "${hhmm}" must be in HH:mm format`);
  }
  const hours = Number.parseInt(match[1]!, 10);
  const mins = Number.parseInt(match[2]!, 10);
  if (hours > 23 || mins > 59) {
    throw new AppError(400, 'INVALID_TIME_VALUE', `Invalid time "${hhmm}"`);
  }
  return hours * 60 + mins;
}

function datesOverlap(
  aStart: Date,
  aEnd: Date | undefined,
  bStart: Date,
  bEnd: Date | undefined
): boolean {
  const aEndMs = aEnd ? aEnd.getTime() : Number.POSITIVE_INFINITY;
  const bEndMs = bEnd ? bEnd.getTime() : Number.POSITIVE_INFINITY;
  return aStart.getTime() <= bEndMs && bStart.getTime() <= aEndMs;
}

async function detectTimetableConflicts(params: {
  instituteId: string;
  branchId: string;
  classBatchId: string;
  teacherId: string;
  dayOfWeek: DayOfWeek;
  startMinute: number;
  endMinute: number;
  room?: string;
  effectiveFrom: Date;
  effectiveTo?: Date;
  excludeEntryIds?: string[];
  session?: mongoose.ClientSession | null;
}): Promise<TimetableConflictDetail[]> {
  const normalizedRoom = params.room?.trim().toUpperCase() || undefined;
  const query: Record<string, unknown> = {
    instituteId: params.instituteId,
    dayOfWeek: params.dayOfWeek,
    status: 'ACTIVE',
    startMinute: { $lt: params.endMinute },
    endMinute: { $gt: params.startMinute }
  };

  if (params.excludeEntryIds && params.excludeEntryIds.length > 0) {
    query._id = { $nin: params.excludeEntryIds };
  }

  const candidates = await TimetableEntryModel.find(query)
    .session(params.session ?? null)
    .lean();

  const conflicts: TimetableConflictDetail[] = [];

  for (const existing of candidates) {
    if (
      !datesOverlap(
        existing.effectiveFrom,
        existing.effectiveTo,
        params.effectiveFrom,
        params.effectiveTo
      )
    ) {
      continue;
    }

    const entryId = existing._id.toString();
    if (existing.teacherId.toString() === params.teacherId) {
      conflicts.push({
        type: 'TEACHER_CONFLICT',
        conflictingEntryId: entryId,
        dayOfWeek: existing.dayOfWeek,
        startTime: existing.startTime,
        endTime: existing.endTime,
        message: `Teacher already scheduled on ${existing.dayOfWeek} ${existing.startTime}-${existing.endTime}`
      });
    }

    if (
      existing.branchId.toString() === params.branchId &&
      existing.classBatchId.toString() === params.classBatchId
    ) {
      conflicts.push({
        type: 'CLASS_BATCH_CONFLICT',
        conflictingEntryId: entryId,
        dayOfWeek: existing.dayOfWeek,
        startTime: existing.startTime,
        endTime: existing.endTime,
        message: `Class/Batch already has a session on ${existing.dayOfWeek} ${existing.startTime}-${existing.endTime}`
      });
    }

    if (
      normalizedRoom &&
      existing.branchId.toString() === params.branchId &&
      existing.room === normalizedRoom
    ) {
      conflicts.push({
        type: 'ROOM_CONFLICT',
        conflictingEntryId: entryId,
        dayOfWeek: existing.dayOfWeek,
        startTime: existing.startTime,
        endTime: existing.endTime,
        message: `Room ${normalizedRoom} is already booked on ${existing.dayOfWeek} ${existing.startTime}-${existing.endTime}`
      });
    }
  }

  return conflicts;
}

async function assertTimetableRefs(params: {
  instituteId: string;
  branchId: string;
  classBatchId: string;
  subjectId: string;
  teacherId: string;
  session?: mongoose.ClientSession | null;
}) {
  await assertInstituteBranch(params.instituteId, params.branchId, {
    requireActive: true,
    session: params.session
  });
  assertValidObjectId(params.classBatchId, 'classBatchId');
  assertValidObjectId(params.subjectId, 'subjectId');
  assertValidObjectId(params.teacherId, 'teacherId');

  const [batch, subject, teacher] = await Promise.all([
    ClassBatchModel.findOne({
      _id: params.classBatchId,
      instituteId: params.instituteId,
      branchId: params.branchId,
      status: 'ACTIVE'
    })
      .session(params.session ?? null)
      .lean(),
    SubjectModel.findOne({
      _id: params.subjectId,
      instituteId: params.instituteId,
      status: 'ACTIVE'
    })
      .session(params.session ?? null)
      .lean(),
    TeacherProfileModel.findOne({
      _id: params.teacherId,
      instituteId: params.instituteId,
      status: 'ACTIVE'
    })
      .session(params.session ?? null)
      .lean()
  ]);

  if (!batch) {
    throw new AppError(404, 'CLASS_BATCH_NOT_FOUND', 'Active Class/Batch not found in branch');
  }
  if (!subject) {
    throw new AppError(404, 'SUBJECT_NOT_FOUND', 'Active Subject not found in institute');
  }
  if (!teacher) {
    throw new AppError(404, 'TEACHER_NOT_FOUND', 'Active Teacher not found in institute');
  }
}

export async function listTimetableEntries(params: {
  instituteId: string;
  branchId?: string;
  classBatchId?: string;
  teacherId?: string;
  dayOfWeek?: DayOfWeek;
  periodLabel?: string;
  status?: 'ACTIVE' | 'REVISED' | 'ARCHIVED' | 'ALL';
}) {
  const filter: Record<string, unknown> = { instituteId: params.instituteId };
  if (params.branchId && params.branchId !== 'ALL') {
    await assertInstituteBranch(params.instituteId, params.branchId);
    filter.branchId = params.branchId;
  }
  if (params.classBatchId) {
    assertValidObjectId(params.classBatchId, 'classBatchId');
    filter.classBatchId = params.classBatchId;
  }
  if (params.teacherId) {
    assertValidObjectId(params.teacherId, 'teacherId');
    filter.teacherId = params.teacherId;
  }
  if (params.dayOfWeek) {
    filter.dayOfWeek = params.dayOfWeek;
  }
  if (params.periodLabel) {
    filter.periodLabel = params.periodLabel.trim();
  }
  if (!params.status || params.status !== 'ALL') {
    filter.status = params.status ?? 'ACTIVE';
  }

  const entries = await TimetableEntryModel.find(filter)
    .sort({ dayOfWeek: 1, startMinute: 1 })
    .populate<{ branchId: { _id: mongoose.Types.ObjectId; name: string } }>('branchId', 'name')
    .populate<{ classBatchId: { _id: mongoose.Types.ObjectId; name: string } }>(
      'classBatchId',
      'name'
    )
    .populate<{ subjectId: { _id: mongoose.Types.ObjectId; name: string } }>('subjectId', 'name')
    .populate<{
      teacherId: { _id: mongoose.Types.ObjectId; userId: mongoose.Types.ObjectId };
    }>('teacherId', 'userId')
    .lean();

  const userIds = entries
    .map((e) => e.teacherId?.userId)
    .filter((id): id is mongoose.Types.ObjectId => Boolean(id));
  const users = await UserModel.find({ _id: { $in: userIds } })
    .select('name')
    .lean();
  const userMap = new Map(users.map((u) => [u._id.toString(), u.name]));

  return entries.map((e) => ({
    id: e._id.toString(),
    branchId: e.branchId?._id ? e.branchId._id.toString() : String(e.branchId),
    branchName: e.branchId?.name,
    classBatchId: e.classBatchId?._id ? e.classBatchId._id.toString() : String(e.classBatchId),
    classBatchName: e.classBatchId?.name,
    subjectId: e.subjectId?._id ? e.subjectId._id.toString() : String(e.subjectId),
    subjectName: e.subjectId?.name,
    teacherId: e.teacherId?._id ? e.teacherId._id.toString() : String(e.teacherId),
    teacherName: e.teacherId?.userId ? userMap.get(e.teacherId.userId.toString()) : undefined,
    dayOfWeek: e.dayOfWeek,
    specificDate: e.specificDate?.toISOString(),
    startTime: e.startTime,
    endTime: e.endTime,
    room: e.room,
    periodLabel: e.periodLabel,
    effectiveFrom: e.effectiveFrom.toISOString(),
    effectiveTo: e.effectiveTo?.toISOString(),
    status: e.status
  }));
}

export async function createTimetableEntry(input: CreateTimetableInput) {
  const startMinute = parseTimeToMinutes(input.startTime);
  const endMinute = parseTimeToMinutes(input.endTime);
  if (endMinute <= startMinute) {
    throw new AppError(400, 'INVALID_TIME_RANGE', 'endTime must be later than startTime');
  }

  return runInTransaction(async (session) => {
    await assertTimetableRefs({
      instituteId: input.instituteId,
      branchId: input.branchId,
      classBatchId: input.classBatchId,
      subjectId: input.subjectId,
      teacherId: input.teacherId,
      session
    });

    const conflicts = await detectTimetableConflicts({
      instituteId: input.instituteId,
      branchId: input.branchId,
      classBatchId: input.classBatchId,
      teacherId: input.teacherId,
      dayOfWeek: input.dayOfWeek,
      startMinute,
      endMinute,
      room: input.room,
      effectiveFrom: input.effectiveFrom,
      effectiveTo: input.effectiveTo,
      session
    });

    if (conflicts.length > 0) {
      throw new AppError(
        409,
        'TIMETABLE_CONFLICT',
        conflicts.map((c) => c.message).join('; '),
        { conflicts }
      );
    }

    const [created] = await TimetableEntryModel.create(
      [
        {
          instituteId: input.instituteId,
          branchId: input.branchId,
          classBatchId: input.classBatchId,
          subjectId: input.subjectId,
          teacherId: input.teacherId,
          dayOfWeek: input.dayOfWeek,
          specificDate: input.specificDate,
          startMinute,
          endMinute,
          startTime: input.startTime,
          endTime: input.endTime,
          room: input.room?.trim().toUpperCase(),
          periodLabel: input.periodLabel.trim(),
          effectiveFrom: input.effectiveFrom,
          effectiveTo: input.effectiveTo,
          status: 'ACTIVE'
        }
      ],
      session ? { session } : undefined
    );

    if (!created) {
      throw new Error('Failed to create timetable entry');
    }

    await recordAuditLog({
      instituteId: input.instituteId,
      branchId: input.branchId,
      actorUserId: input.actorUserId,
      actorRole: 'OWNER',
      action: 'TIMETABLE_ENTRY_CREATED',
      targetType: 'TimetableEntry',
      targetId: created._id.toString(),
      metadata: {
        dayOfWeek: created.dayOfWeek,
        startTime: created.startTime,
        endTime: created.endTime,
        periodLabel: created.periodLabel
      },
      session
    });

    const list = await listTimetableEntries({
      instituteId: input.instituteId,
      branchId: input.branchId,
      dayOfWeek: created.dayOfWeek
    });
    return list.find((e) => e.id === created._id.toString()) ?? { id: created._id.toString() };
  });
}

export async function reviseTimetablePeriod(params: {
  instituteId: string;
  actorUserId: string;
  branchId: string;
  periodLabel: string;
  effectiveFrom: Date;
  entries: Array<{
    classBatchId: string;
    subjectId: string;
    teacherId: string;
    dayOfWeek: DayOfWeek;
    startTime: string;
    endTime: string;
    room?: string;
  }>;
}) {
  return runInTransaction(async (session) => {
    await assertInstituteBranch(params.instituteId, params.branchId, {
      requireActive: true,
      session
    });

    const existingActive = await TimetableEntryModel.find({
      instituteId: params.instituteId,
      branchId: params.branchId,
      periodLabel: params.periodLabel.trim(),
      status: 'ACTIVE'
    })
      .session(session)
      .lean();

    const excludeIds = existingActive.map((e) => e._id.toString());

    // Validate all new entries both against external active slots and against each other
    const prepared: Array<{
      classBatchId: string;
      subjectId: string;
      teacherId: string;
      dayOfWeek: DayOfWeek;
      startMinute: number;
      endMinute: number;
      startTime: string;
      endTime: string;
      room?: string;
    }> = [];

    for (const item of params.entries) {
      const startMinute = parseTimeToMinutes(item.startTime);
      const endMinute = parseTimeToMinutes(item.endTime);
      if (endMinute <= startMinute) {
        throw new AppError(400, 'INVALID_TIME_RANGE', 'endTime must be later than startTime');
      }

      await assertTimetableRefs({
        instituteId: params.instituteId,
        branchId: params.branchId,
        classBatchId: item.classBatchId,
        subjectId: item.subjectId,
        teacherId: item.teacherId,
        session
      });

      const externalConflicts = await detectTimetableConflicts({
        instituteId: params.instituteId,
        branchId: params.branchId,
        classBatchId: item.classBatchId,
        teacherId: item.teacherId,
        dayOfWeek: item.dayOfWeek,
        startMinute,
        endMinute,
        room: item.room,
        effectiveFrom: params.effectiveFrom,
        excludeEntryIds: excludeIds,
        session
      });
      if (externalConflicts.length > 0) {
        throw new AppError(409, 'TIMETABLE_CONFLICT', externalConflicts[0]!.message, {
          conflicts: externalConflicts
        });
      }

      // Intra-batch overlap check among entries in the revised timetable
      const normalizedRoom = item.room?.trim().toUpperCase();
      for (const prev of prepared) {
        if (
          prev.dayOfWeek === item.dayOfWeek &&
          prev.startMinute < endMinute &&
          startMinute < prev.endMinute
        ) {
          if (prev.teacherId === item.teacherId) {
            throw new AppError(
              409,
              'TIMETABLE_CONFLICT',
              `Revised timetable has teacher overlap on ${item.dayOfWeek} ${item.startTime}-${item.endTime}`
            );
          }
          if (prev.classBatchId === item.classBatchId) {
            throw new AppError(
              409,
              'TIMETABLE_CONFLICT',
              `Revised timetable has class/batch overlap on ${item.dayOfWeek} ${item.startTime}-${item.endTime}`
            );
          }
          if (normalizedRoom && prev.room === normalizedRoom) {
            throw new AppError(
              409,
              'TIMETABLE_CONFLICT',
              `Revised timetable has room ${normalizedRoom} overlap on ${item.dayOfWeek} ${item.startTime}-${item.endTime}`
            );
          }
        }
      }

      prepared.push({
        ...item,
        startMinute,
        endMinute,
        room: normalizedRoom
      });
    }

    if (excludeIds.length > 0) {
      await TimetableEntryModel.updateMany(
        { _id: { $in: excludeIds } },
        { $set: { status: 'REVISED', effectiveTo: new Date() } },
        session ? { session } : undefined
      );
    }

    const docs = prepared.map((item) => ({
      instituteId: params.instituteId,
      branchId: params.branchId,
      classBatchId: item.classBatchId,
      subjectId: item.subjectId,
      teacherId: item.teacherId,
      dayOfWeek: item.dayOfWeek,
      startMinute: item.startMinute,
      endMinute: item.endMinute,
      startTime: item.startTime,
      endTime: item.endTime,
      room: item.room,
      periodLabel: params.periodLabel.trim(),
      effectiveFrom: params.effectiveFrom,
      status: 'ACTIVE' as const
    }));

    const inserted = await TimetableEntryModel.create(
      docs,
      session ? { session, ordered: true } : undefined
    );

    await recordAuditLog({
      instituteId: params.instituteId,
      branchId: params.branchId,
      actorUserId: params.actorUserId,
      actorRole: 'OWNER',
      action: 'TIMETABLE_PERIOD_REVISED',
      targetType: 'TimetableEntry',
      metadata: {
        periodLabel: params.periodLabel,
        revisedCount: excludeIds.length,
        createdCount: inserted.length
      },
      session
    });

    return {
      revisedCount: excludeIds.length,
      createdCount: inserted.length
    };
  });
}

export async function previewTimetableCsvImport(params: {
  instituteId: string;
  branchId: string;
  csvBuffer: Buffer;
}) {
  await assertInstituteBranch(params.instituteId, params.branchId, { requireActive: true });

  let records: Record<string, string>[];
  try {
    records = parseCsvSync(params.csvBuffer, {
      bom: true,
      columns: true,
      skip_empty_lines: true,
      trim: true
    }) as Record<string, string>[];
  } catch {
    throw new AppError(400, 'MALFORMED_CSV', 'Could not parse timetable CSV');
  }

  const [batches, subjects, teachers] = await Promise.all([
    ClassBatchModel.find({
      instituteId: params.instituteId,
      branchId: params.branchId,
      status: 'ACTIVE'
    }).lean(),
    SubjectModel.find({ instituteId: params.instituteId, status: 'ACTIVE' }).lean(),
    TeacherProfileModel.find({ instituteId: params.instituteId, status: 'ACTIVE' })
      .populate<{ userId: { _id: mongoose.Types.ObjectId; email: string; name: string } }>(
        'userId',
        'email name'
      )
      .lean()
  ]);

  const batchMap = new Map(batches.map((b) => [b.code.toUpperCase(), b]));
  const subjectMap = new Map(subjects.map((s) => [s.code.toUpperCase(), s]));
  const teacherMap = new Map(
    teachers
      .filter((t) => t.userId?.email)
      .map((t) => [t.userId.email.toLowerCase(), t])
  );

  const daySet = new Set<string>(DAYS_OF_WEEK);
  const now = new Date();
  const previewRows = [];

  for (let i = 0; i < records.length; i += 1) {
    const row = records[i] ?? {};
    const errors: string[] = [];
    const dayRaw = (row.dayOfWeek ?? row.day ?? '').toUpperCase();
    const startTime = row.startTime ?? '';
    const endTime = row.endTime ?? '';
    const batchCode = (row.classBatchCode ?? row.batchCode ?? '').toUpperCase();
    const subjectCode = (row.subjectCode ?? '').toUpperCase();
    const teacherEmail = (row.teacherEmail ?? '').toLowerCase();
    const room = row.room?.trim().toUpperCase() || undefined;
    const periodLabel = row.periodLabel?.trim() || 'Default Term';

    if (!daySet.has(dayRaw)) errors.push(`Invalid dayOfWeek "${dayRaw}"`);

    let startMinute = -1;
    let endMinute = -1;
    try {
      startMinute = parseTimeToMinutes(startTime);
      endMinute = parseTimeToMinutes(endTime);
      if (endMinute <= startMinute) errors.push('endTime must be after startTime');
    } catch (e) {
      errors.push(e instanceof Error ? e.message : 'Invalid time');
    }

    const batch = batchMap.get(batchCode);
    if (!batch) errors.push(`Class/Batch "${batchCode}" not found in branch`);

    const subject = subjectMap.get(subjectCode);
    if (!subject) errors.push(`Subject "${subjectCode}" not found`);

    const teacher = teacherMap.get(teacherEmail);
    if (!teacher) errors.push(`Teacher "${teacherEmail}" not found`);

    let conflicts: TimetableConflictDetail[] = [];
    if (errors.length === 0 && batch && subject && teacher) {
      conflicts = await detectTimetableConflicts({
        instituteId: params.instituteId,
        branchId: params.branchId,
        classBatchId: batch._id.toString(),
        teacherId: teacher._id.toString(),
        dayOfWeek: dayRaw as DayOfWeek,
        startMinute,
        endMinute,
        room,
        effectiveFrom: now
      });
    }

    previewRows.push({
      rowNumber: i + 2,
      dayOfWeek: dayRaw,
      startTime,
      endTime,
      classBatchCode: batchCode,
      subjectCode,
      teacherEmail,
      room,
      periodLabel,
      status: errors.length > 0 ? 'INVALID' : conflicts.length > 0 ? 'CONFLICT' : 'VALID',
      errors,
      conflicts
    });
  }

  return {
    total: previewRows.length,
    valid: previewRows.filter((r) => r.status === 'VALID').length,
    conflicts: previewRows.filter((r) => r.status === 'CONFLICT').length,
    invalid: previewRows.filter((r) => r.status === 'INVALID').length,
    rows: previewRows
  };
}

export async function archiveTimetableEntry(
  instituteId: string,
  actorUserId: string,
  entryId: string
) {
  assertValidObjectId(entryId, 'entryId');
  const updated = await TimetableEntryModel.findOneAndUpdate(
    { _id: entryId, instituteId },
    { $set: { status: 'ARCHIVED' } },
    { returnDocument: 'after' }
  ).lean();
  if (!updated) {
    throw new AppError(404, 'TIMETABLE_ENTRY_NOT_FOUND', 'Timetable entry not found');
  }

  await recordAuditLog({
    instituteId,
    branchId: updated.branchId.toString(),
    actorUserId,
    actorRole: 'OWNER',
    action: 'TIMETABLE_ENTRY_ARCHIVED',
    targetType: 'TimetableEntry',
    targetId: updated._id.toString()
  });

  return { id: updated._id.toString(), status: updated.status };
}
