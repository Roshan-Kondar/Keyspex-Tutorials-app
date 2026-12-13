import { parse as parseCsvSync } from 'csv-parse/sync';
import ExcelJS from 'exceljs';
import { runInTransaction } from '../../config/db.js';
import { assertInstituteBranch, assertValidObjectId } from '../../middleware/authorize.js';
import { AppError } from '../../middleware/errorHandler.js';
import { runIdempotent } from '../../middleware/idempotency.js';
import { ClassBatchModel } from '../../models/ClassBatch.js';
import { ImportJobModel, type IImportRowPreview } from '../../models/ImportJob.js';
import { InstituteModel } from '../../models/Institute.js';
import { StudentModel } from '../../models/Student.js';
import { buildSafeCsv } from '../../utils/csvSafe.js';
import { recordAuditLog } from '../audit/audit.service.js';
import { generateNextStudentCode } from '../students/student.service.js';

export const IMPORT_TARGET_FIELDS = [
  'studentCode',
  'fullName',
  'phone',
  'email',
  'guardianName',
  'guardianPhone',
  'guardianRelation',
  'classBatchCode',
  'admissionDate',
  'notes'
] as const;

export type ImportTargetField = (typeof IMPORT_TARGET_FIELDS)[number];

const MAX_IMPORT_ROWS = 2000;

const HEADER_ALIASES: Record<ImportTargetField, readonly string[]> = {
  studentCode: ['studentcode', 'student_code', 'code', 'studentid', 'rollno', 'admissionno'],
  fullName: ['fullname', 'full_name', 'studentname', 'student_name', 'name'],
  phone: ['phone', 'mobile', 'mobilenumber', 'contact', 'contactnumber', 'studentphone', 'studentmobile', 'phonenumber'],
  email: ['email', 'emailaddress', 'studentemail'],
  guardianName: ['guardianname', 'guardian_name', 'parentname', 'parent_name', 'guardian', 'fathername', 'mothername'],
  guardianPhone: [
    'guardianphone',
    'guardian_phone',
    'guardianmobile',
    'parentphone',
    'parent_phone',
    'parentmobile',
    'parentnumber',
    'guardiancontact',
    'parentcontact',
    'fathermobile',
    'fatherphone'
  ],
  guardianRelation: ['guardianrelation', 'relation', 'relationship'],
  classBatchCode: ['classbatchcode', 'batchcode', 'batch', 'class', 'classcode', 'course'],
  admissionDate: ['admissiondate', 'admission_date', 'enrollmentdate', 'joiningdate'],
  notes: ['notes', 'remarks', 'comment']
};

function normalizeHeaderKey(header: string): string {
  return header.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function normalizePhone(raw: string): string {
  return raw.replace(/[\s()-]/g, '').trim();
}

function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

function isValidPhone(phone: string): boolean {
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

function extractExcelCellText(value: ExcelJS.CellValue): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' || typeof value === 'boolean') return String(value).trim();
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object') {
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join('').trim();
    }
    if ('text' in value && typeof value.text === 'string') {
      return value.text.trim();
    }
    if ('result' in value && value.result !== undefined) {
      return extractExcelCellText(value.result as ExcelJS.CellValue);
    }
  }
  return '';
}

export async function parseSpreadsheetBuffer(params: {
  buffer: Buffer;
  fileName: string;
  mimeType: string;
}): Promise<{ headers: string[]; rows: Record<string, string>[] }> {
  const lowerName = params.fileName.toLowerCase();
  const isCsv =
    lowerName.endsWith('.csv') ||
    params.mimeType === 'text/csv' ||
    params.mimeType === 'text/plain';
  const isXlsx =
    lowerName.endsWith('.xlsx') ||
    params.mimeType ===
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

  if (!isCsv && !isXlsx) {
    throw new AppError(
      400,
      'UNSUPPORTED_FILE_TYPE',
      'Only .csv and .xlsx spreadsheet files are supported'
    );
  }

  if (params.buffer.length === 0) {
    throw new AppError(400, 'EMPTY_FILE', 'Uploaded spreadsheet file is empty');
  }

  if (isCsv) {
    let records: unknown[][];
    try {
      records = parseCsvSync(params.buffer, {
        bom: true,
        skip_empty_lines: true,
        relax_column_count: true
      }) as unknown[][];
    } catch {
      throw new AppError(400, 'MALFORMED_CSV', 'Could not parse CSV file');
    }

    if (records.length < 2) {
      throw new AppError(
        400,
        'NO_DATA_ROWS',
        'Spreadsheet must include a header row and at least one data row'
      );
    }

    const headerRow = (records[0] ?? []).map((cell) => String(cell ?? '').trim());
    const headers = headerRow.filter((h) => h.length > 0);
    if (headers.length === 0) {
      throw new AppError(400, 'MISSING_HEADERS', 'Spreadsheet header row is empty');
    }

    const dataRows = records.slice(1);
    if (dataRows.length > MAX_IMPORT_ROWS) {
      throw new AppError(
        400,
        'ROW_LIMIT_EXCEEDED',
        `Import exceeds maximum of ${MAX_IMPORT_ROWS} rows per batch`
      );
    }

    const parsedRows: Record<string, string>[] = dataRows.map((row) => {
      const obj: Record<string, string> = {};
      headerRow.forEach((header, idx) => {
        if (header) {
          obj[header] = String(row[idx] ?? '').trim();
        }
      });
      return obj;
    });

    return { headers, rows: parsedRows };
  }

  // XLSX parsing
  const workbook = new ExcelJS.Workbook();
  try {
    // @ts-expect-error Node Buffer satisfies ExcelJS load buffer at runtime
    await workbook.xlsx.load(params.buffer);
  } catch {
    throw new AppError(400, 'MALFORMED_XLSX', 'Could not parse .xlsx workbook');
  }

  const sheet = workbook.worksheets[0];
  if (!sheet || sheet.rowCount < 2) {
    throw new AppError(
      400,
      'NO_DATA_ROWS',
      'Workbook must contain a header row and at least one data row'
    );
  }

  const headerValues: string[] = [];
  const firstRow = sheet.getRow(1);
  firstRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    headerValues[colNumber - 1] = extractExcelCellText(cell.value);
  });

  const headers = headerValues.filter((h) => h.length > 0);
  if (headers.length === 0) {
    throw new AppError(400, 'MISSING_HEADERS', 'Worksheet header row is empty');
  }

  const rows: Record<string, string>[] = [];
  for (let rowIndex = 2; rowIndex <= sheet.rowCount; rowIndex += 1) {
    const row = sheet.getRow(rowIndex);
    const obj: Record<string, string> = {};
    let hasAnyValue = false;

    headerValues.forEach((header, colIdx) => {
      if (!header) return;
      const text = extractExcelCellText(row.getCell(colIdx + 1).value);
      obj[header] = text;
      if (text.length > 0) hasAnyValue = true;
    });

    if (hasAnyValue) {
      rows.push(obj);
      if (rows.length > MAX_IMPORT_ROWS) {
        throw new AppError(
          400,
          'ROW_LIMIT_EXCEEDED',
          `Import exceeds maximum of ${MAX_IMPORT_ROWS} rows per batch`
        );
      }
    }
  }

  if (rows.length === 0) {
    throw new AppError(400, 'NO_DATA_ROWS', 'Worksheet has no non-empty data rows');
  }

  return { headers, rows };
}

export function suggestColumnMapping(headers: readonly string[]): Record<string, string> {
  const mapping: Record<string, string> = {};
  const usedTargets = new Set<string>();

  for (const header of headers) {
    const normalized = normalizeHeaderKey(header);
    for (const target of IMPORT_TARGET_FIELDS) {
      if (usedTargets.has(target)) continue;
      if (HEADER_ALIASES[target].includes(normalized)) {
        mapping[target] = header;
        usedTargets.add(target);
        break;
      }
    }
  }

  return mapping;
}

function sanitizeColumnMapping(rawMapping?: Record<string, string>): Record<string, string> {
  if (!rawMapping) return {};
  const allowedSet = new Set<string>(IMPORT_TARGET_FIELDS);
  const clean: Record<string, string> = {};
  for (const [targetField, sourceHeader] of Object.entries(rawMapping)) {
    // Security: strictly ignore any disallowed internal keys (_id, role, instituteId, etc.)
    if (allowedSet.has(targetField) && typeof sourceHeader === 'string' && sourceHeader.trim()) {
      clean[targetField] = sourceHeader.trim();
    }
  }
  return clean;
}

async function evaluateImportRows(params: {
  instituteId: string;
  branchId: string;
  defaultClassBatchId?: string | null;
  rawRows: Record<string, string>[];
  columnMapping: Record<string, string>;
}): Promise<{
  evaluatedRows: IImportRowPreview[];
  summary: {
    total: number;
    valid: number;
    invalid: number;
    duplicate: number;
    created: number;
    updated: number;
    skipped: number;
    failed: number;
  };
}> {
  const [institute, existingStudents, branchBatches] = await Promise.all([
    InstituteModel.findById(params.instituteId).lean(),
    StudentModel.find({ instituteId: params.instituteId })
      .select('_id studentCode fullName phone')
      .lean(),
    ClassBatchModel.find({
      instituteId: params.instituteId,
      branchId: params.branchId,
      status: 'ACTIVE'
    })
      .select('_id code name')
      .lean()
  ]);

  const strategy = institute?.settings?.duplicateMatchStrategy ?? 'CODE_OR_PHONE_NAME';
  const batchByCode = new Map(branchBatches.map((b) => [b.code.toUpperCase(), b]));

  const existingByCode = new Map<string, string>();
  const existingByNamePhone = new Map<string, string>();
  for (const st of existingStudents) {
    existingByCode.set(st.studentCode.toUpperCase(), st._id.toString());
    const namePhoneKey = `${st.fullName.trim().toLowerCase()}|${st.phone.replace(/\D/g, '')}`;
    existingByNamePhone.set(namePhoneKey, st._id.toString());
  }

  const seenCodesInFile = new Set<string>();
  const seenNamePhoneInFile = new Set<string>();

  let validCount = 0;
  let invalidCount = 0;
  let duplicateCount = 0;

  const evaluatedRows: IImportRowPreview[] = params.rawRows.map((raw, idx) => {
    const rowNumber = idx + 2; // 1-indexed spreadsheet row with header at row 1
    const getMapped = (field: ImportTargetField): string => {
      const sourceCol = params.columnMapping[field];
      return sourceCol ? (raw[sourceCol] ?? '').trim() : '';
    };

    const studentCodeRaw = getMapped('studentCode').toUpperCase();
    const fullName = getMapped('fullName');
    const phone = normalizePhone(getMapped('phone'));
    const emailRaw = getMapped('email');
    const email = emailRaw ? normalizeEmail(emailRaw) : undefined;
    const guardianName = getMapped('guardianName');
    const guardianPhone = normalizePhone(getMapped('guardianPhone'));
    const guardianRelation = getMapped('guardianRelation') || undefined;
    const classBatchCode = getMapped('classBatchCode').toUpperCase() || undefined;
    const admissionDateStr = getMapped('admissionDate') || undefined;
    const notes = getMapped('notes') || undefined;

    const errors: string[] = [];
    if (fullName.length < 2) errors.push('Missing or too-short student fullName');
    if (!phone || !isValidPhone(phone)) errors.push('Invalid or missing student phone');
    if (email && !isValidEmail(email)) errors.push('Invalid email address');
    if (guardianName.length < 2) errors.push('Missing or too-short guardianName');
    if (!guardianPhone || !isValidPhone(guardianPhone)) {
      errors.push('Invalid or missing guardianPhone');
    }

    if (classBatchCode && !batchByCode.has(classBatchCode)) {
      errors.push(`Class/Batch code "${classBatchCode}" not found in target branch`);
    }

    if (admissionDateStr) {
      const parsedDate = new Date(admissionDateStr);
      if (Number.isNaN(parsedDate.getTime())) {
        errors.push(`Invalid admissionDate "${admissionDateStr}"`);
      }
    }

    const normalized = {
      ...(studentCodeRaw ? { studentCode: studentCodeRaw } : {}),
      fullName,
      phone,
      ...(email ? { email } : {}),
      guardianName,
      guardianPhone,
      ...(guardianRelation ? { guardianRelation } : {}),
      ...(classBatchCode ? { classBatchCode } : {}),
      ...(admissionDateStr ? { admissionDate: admissionDateStr } : {}),
      ...(notes ? { notes } : {})
    };

    if (errors.length > 0) {
      invalidCount += 1;
      return {
        rowNumber,
        raw,
        normalized,
        status: 'INVALID',
        rowErrors: errors
      };
    }

    const namePhoneKey = `${fullName.toLowerCase()}|${phone.replace(/\D/g, '')}`;
    let duplicateReason: string | undefined;
    let matchedStudentId: string | undefined;

    if (studentCodeRaw && existingByCode.has(studentCodeRaw)) {
      duplicateReason = `Matches existing student code ${studentCodeRaw}`;
      matchedStudentId = existingByCode.get(studentCodeRaw);
    } else if (studentCodeRaw && seenCodesInFile.has(studentCodeRaw)) {
      duplicateReason = `Duplicate student code ${studentCodeRaw} within uploaded file`;
    } else if (strategy === 'CODE_OR_PHONE_NAME' && existingByNamePhone.has(namePhoneKey)) {
      duplicateReason = `Matches existing student (${fullName} / ${phone})`;
      matchedStudentId = existingByNamePhone.get(namePhoneKey);
    } else if (strategy === 'CODE_OR_PHONE_NAME' && seenNamePhoneInFile.has(namePhoneKey)) {
      duplicateReason = `Duplicate student (${fullName} / ${phone}) within uploaded file`;
    }

    if (studentCodeRaw) seenCodesInFile.add(studentCodeRaw);
    seenNamePhoneInFile.add(namePhoneKey);

    if (duplicateReason) {
      duplicateCount += 1;
      return {
        rowNumber,
        raw,
        normalized,
        status: 'DUPLICATE',
        rowErrors: [],
        duplicateReason,
        matchedStudentId
      };
    }

    validCount += 1;
    return {
      rowNumber,
      raw,
      normalized,
      status: 'VALID',
      rowErrors: []
    };
  });

  return {
    evaluatedRows,
    summary: {
      total: evaluatedRows.length,
      valid: validCount,
      invalid: invalidCount,
      duplicate: duplicateCount,
      created: 0,
      updated: 0,
      skipped: 0,
      failed: 0
    }
  };
}

export async function generateImportTemplate(format: 'csv' | 'xlsx'): Promise<{
  contentType: string;
  fileName: string;
  data: Buffer | string;
}> {
  const headers = [...IMPORT_TARGET_FIELDS];
  const sampleRow = [
    'KSPX-SAMPLE-01',
    'Aarav Sample',
    '+919000000001',
    'aarav.sample@example.test',
    'Rohan Sample',
    '+919000000002',
    'Father',
    '',
    '2026-06-15',
    'Sample row — replace before upload'
  ];

  if (format === 'csv') {
    return {
      contentType: 'text/csv; charset=utf-8',
      fileName: 'keyspex-student-import-template.csv',
      data: buildSafeCsv(headers, [sampleRow])
    };
  }

  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet('Students');
  sheet.addRow(headers);
  sheet.addRow(sampleRow);
  const arrayBuf = await workbook.xlsx.writeBuffer();
  return {
    contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    fileName: 'keyspex-student-import-template.xlsx',
    data: Buffer.from(arrayBuf)
  };
}

export async function createImportPreview(params: {
  instituteId: string;
  actorUserId: string;
  branchId: string;
  defaultClassBatchId?: string;
  mode: 'TEMPLATE' | 'FLEXIBLE_MAPPING';
  importBehavior?: 'CREATE_ONLY' | 'UPDATE_EXISTING';
  columnMapping?: Record<string, string>;
  file: { buffer: Buffer; originalname: string; mimetype: string };
}) {
  await assertInstituteBranch(params.instituteId, params.branchId, { requireActive: true });

  if (params.defaultClassBatchId) {
    assertValidObjectId(params.defaultClassBatchId, 'defaultClassBatchId');
    const batch = await ClassBatchModel.findOne({
      _id: params.defaultClassBatchId,
      instituteId: params.instituteId,
      branchId: params.branchId
    }).lean();
    if (!batch) {
      throw new AppError(
        404,
        'CLASS_BATCH_NOT_FOUND',
        'Default class/batch not found in target branch'
      );
    }
  }

  const { headers, rows } = await parseSpreadsheetBuffer({
    buffer: params.file.buffer,
    fileName: params.file.originalname,
    mimeType: params.file.mimetype
  });

  const suggested = suggestColumnMapping(headers);
  const custom = sanitizeColumnMapping(params.columnMapping);
  const effectiveMapping =
    Object.keys(custom).length > 0 ? custom : suggested;

  const { evaluatedRows, summary } = await evaluateImportRows({
    instituteId: params.instituteId,
    branchId: params.branchId,
    defaultClassBatchId: params.defaultClassBatchId,
    rawRows: rows,
    columnMapping: effectiveMapping
  });

  const job = await ImportJobModel.create({
    instituteId: params.instituteId,
    branchId: params.branchId,
    defaultClassBatchId: params.defaultClassBatchId ?? null,
    createdByUserId: params.actorUserId,
    mode: params.mode,
    importBehavior: params.importBehavior ?? 'CREATE_ONLY',
    fileName: params.file.originalname,
    mimeType: params.file.mimetype,
    status: 'PREVIEW',
    detectedHeaders: headers,
    columnMapping: effectiveMapping,
    rows: evaluatedRows,
    summary
  });

  return {
    jobId: job._id.toString(),
    status: job.status,
    mode: job.mode,
    importBehavior: job.importBehavior,
    detectedHeaders: job.detectedHeaders,
    suggestedMapping: suggested,
    columnMapping: job.columnMapping,
    summary: job.summary,
    rows: job.rows
  };
}

export async function updateImportMapping(params: {
  instituteId: string;
  jobId: string;
  columnMapping: Record<string, string>;
  importBehavior?: 'CREATE_ONLY' | 'UPDATE_EXISTING';
}) {
  assertValidObjectId(params.jobId, 'jobId');
  const job = await ImportJobModel.findOne({
    _id: params.jobId,
    instituteId: params.instituteId
  });

  if (!job) {
    throw new AppError(404, 'IMPORT_JOB_NOT_FOUND', 'Import job not found');
  }
  if (job.status !== 'PREVIEW') {
    throw new AppError(409, 'IMPORT_ALREADY_FINALIZED', 'Import job has already been finalized');
  }

  const cleanMapping = sanitizeColumnMapping(params.columnMapping);
  const rawRows = job.rows.map((r) => r.raw);

  const { evaluatedRows, summary } = await evaluateImportRows({
    instituteId: params.instituteId,
    branchId: job.branchId.toString(),
    defaultClassBatchId: job.defaultClassBatchId ? job.defaultClassBatchId.toString() : null,
    rawRows,
    columnMapping: cleanMapping
  });

  job.columnMapping = cleanMapping;
  if (params.importBehavior) {
    job.importBehavior = params.importBehavior;
  }
  job.rows = evaluatedRows;
  job.summary = summary;
  await job.save();

  return {
    jobId: job._id.toString(),
    status: job.status,
    mode: job.mode,
    importBehavior: job.importBehavior,
    detectedHeaders: job.detectedHeaders,
    columnMapping: job.columnMapping,
    summary: job.summary,
    rows: job.rows
  };
}

export async function confirmImportJob(params: {
  instituteId: string;
  actorUserId: string;
  jobId: string;
  idempotencyKey?: string;
}) {
  assertValidObjectId(params.jobId, 'jobId');

  return runIdempotent({
    instituteId: params.instituteId,
    scope: 'STUDENT_IMPORT_CONFIRM',
    idempotencyKey: params.idempotencyKey,
    payload: { jobId: params.jobId },
    execute: async () => {
      const result = await runInTransaction(async (session) => {
        const job = await ImportJobModel.findOne({
          _id: params.jobId,
          instituteId: params.instituteId
        }).session(session);

        if (!job) {
          throw new AppError(404, 'IMPORT_JOB_NOT_FOUND', 'Import job not found');
        }

        if (job.status === 'CONFIRMED') {
          return {
            jobId: job._id.toString(),
            status: job.status,
            summary: job.summary,
            rows: job.rows
          };
        }

        await assertInstituteBranch(params.instituteId, job.branchId.toString(), {
          requireActive: true,
          session
        });

        const branchBatches = await ClassBatchModel.find({
          instituteId: params.instituteId,
          branchId: job.branchId,
          status: 'ACTIVE'
        })
          .session(session)
          .lean();
        const batchByCode = new Map(branchBatches.map((b) => [b.code.toUpperCase(), b._id]));

        let created = 0;
        let updated = 0;
        let skipped = 0;
        let failed = 0;

        for (const row of job.rows) {
          if (row.status === 'INVALID') {
            failed += 1;
            continue;
          }

          if (row.status === 'DUPLICATE') {
            if (job.importBehavior === 'UPDATE_EXISTING' && row.matchedStudentId) {
              const targetBatchId = row.normalized.classBatchCode
                ? batchByCode.get(row.normalized.classBatchCode.toUpperCase())
                : undefined;

              await StudentModel.updateOne(
                { _id: row.matchedStudentId, instituteId: params.instituteId },
                {
                  $set: {
                    fullName: row.normalized.fullName,
                    phone: row.normalized.phone,
                    ...(row.normalized.email ? { email: row.normalized.email } : {}),
                    guardianName: row.normalized.guardianName,
                    guardianPhone: row.normalized.guardianPhone,
                    ...(row.normalized.guardianRelation
                      ? { guardianRelation: row.normalized.guardianRelation }
                      : {}),
                    ...(targetBatchId ? { classBatchId: targetBatchId } : {}),
                    ...(row.normalized.notes ? { notes: row.normalized.notes } : {})
                  }
                },
                session ? { session } : undefined
              );
              updated += 1;
            } else {
              skipped += 1;
            }
            continue;
          }

          // VALID row — create safely
          const studentCode = row.normalized.studentCode
            ? row.normalized.studentCode.toUpperCase()
            : await generateNextStudentCode(params.instituteId, session);

          const batchId = row.normalized.classBatchCode
            ? batchByCode.get(row.normalized.classBatchCode.toUpperCase()) ?? null
            : job.defaultClassBatchId ?? null;

          const admissionDate = row.normalized.admissionDate
            ? new Date(row.normalized.admissionDate)
            : new Date();

          await StudentModel.create(
            [
              {
                instituteId: params.instituteId,
                branchId: job.branchId,
                classBatchId: batchId,
                studentCode,
                fullName: row.normalized.fullName!,
                phone: row.normalized.phone!,
                email: row.normalized.email,
                guardianName: row.normalized.guardianName!,
                guardianPhone: row.normalized.guardianPhone!,
                guardianRelation: row.normalized.guardianRelation,
                enrollmentStatus: 'ACTIVE',
                admissionDate,
                notes: row.normalized.notes,
                importJobId: job._id
              }
            ],
            session ? { session } : undefined
          );
          created += 1;
        }

        job.status = 'CONFIRMED';
        job.confirmedAt = new Date();
        job.summary = {
          ...job.summary,
          created,
          updated,
          skipped,
          failed
        };
        await job.save({ session: session ?? undefined });

        await recordAuditLog({
          instituteId: params.instituteId,
          branchId: job.branchId.toString(),
          actorUserId: params.actorUserId,
          actorRole: 'OWNER',
          action: 'STUDENT_IMPORT_CONFIRMED',
          targetType: 'ImportJob',
          targetId: job._id.toString(),
          metadata: {
            created,
            updated,
            skipped,
            failed,
            duplicate: job.summary.duplicate
          },
          session
        });

        return {
          jobId: job._id.toString(),
          status: job.status,
          summary: job.summary,
          rows: job.rows
        };
      });

      return { statusCode: 200, body: { success: true, data: result } };
    }
  });
}

export async function getImportJob(instituteId: string, jobId: string) {
  assertValidObjectId(jobId, 'jobId');
  const job = await ImportJobModel.findOne({ _id: jobId, instituteId }).lean();
  if (!job) {
    throw new AppError(404, 'IMPORT_JOB_NOT_FOUND', 'Import job not found');
  }
  return {
    jobId: job._id.toString(),
    branchId: job.branchId.toString(),
    status: job.status,
    mode: job.mode,
    importBehavior: job.importBehavior,
    fileName: job.fileName,
    detectedHeaders: job.detectedHeaders,
    columnMapping: job.columnMapping,
    summary: job.summary,
    rows: job.rows,
    confirmedAt: job.confirmedAt?.toISOString()
  };
}

export async function buildImportErrorCsv(instituteId: string, jobId: string): Promise<string> {
  const job = await getImportJob(instituteId, jobId);
  const headers = ['RowNumber', 'Status', 'StudentCode', 'FullName', 'Phone', 'Reasons'];
  const issueRows = job.rows
    .filter((r) => r.status !== 'VALID')
    .map((r) => [
      r.rowNumber,
      r.status,
      r.normalized.studentCode ?? '',
      r.normalized.fullName ?? '',
      r.normalized.phone ?? '',
      r.status === 'DUPLICATE' ? r.duplicateReason ?? 'Duplicate' : r.rowErrors.join('; ')
    ]);

  return buildSafeCsv(headers, issueRows);
}
