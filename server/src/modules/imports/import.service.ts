import argon2 from 'argon2';
import { parse as parseCsvSync } from 'csv-parse/sync';
import ExcelJS from 'exceljs';
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { runInTransaction } from '../../config/db.js';
import { assertInstituteBranch, assertValidObjectId } from '../../middleware/authorize.js';
import { AppError } from '../../middleware/errorHandler.js';
import { runIdempotent } from '../../middleware/idempotency.js';
import { BranchModel } from '../../models/Branch.js';
import { ClassBatchModel } from '../../models/ClassBatch.js';
import { GuardianLinkModel } from '../../models/GuardianLink.js';
import {
  ImportJobModel,
  type IImportRowPreview,
  type ImportType
} from '../../models/ImportJob.js';
import { InstituteModel } from '../../models/Institute.js';
import { StudentModel } from '../../models/Student.js';
import { TeacherAssignmentModel } from '../../models/TeacherAssignment.js';
import { TeacherProfileModel } from '../../models/TeacherProfile.js';
import { UserModel } from '../../models/User.js';
import { decryptCredentialSecret, encryptCredentialSecret } from '../../utils/credentialVault.js';
import { buildSafeCsv } from '../../utils/csvSafe.js';
import { normalizePhone as normalizeCanonicalPhone } from '../../utils/phone.js';
import { recordAuditLog } from '../audit/audit.service.js';
import {
  buildClassStudentCodeBase,
  formatClassStudentCode,
  getNextSequenceForBase
} from '../students/student.service.js';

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

export const TEACHER_IMPORT_TARGET_FIELDS = [
  'fullName',
  'email',
  'phone',
  'qualification',
  'branchCodes'
] as const;

export type ImportTargetField = (typeof IMPORT_TARGET_FIELDS)[number];
export type TeacherImportTargetField = (typeof TEACHER_IMPORT_TARGET_FIELDS)[number];

const MAX_IMPORT_ROWS = 2000;
const HASH_CONCURRENCY = 16;

const HEADER_ALIASES: Record<ImportTargetField, readonly string[]> = {
  studentCode: ['studentcode', 'student_code', 'code', 'studentid', 'rollno', 'admissionno'],
  fullName: ['fullname', 'full_name', 'studentname', 'student_name', 'name'],
  phone: [
    'phone',
    'mobile',
    'mobilenumber',
    'contact',
    'contactnumber',
    'studentphone',
    'studentmobile',
    'phonenumber'
  ],
  email: ['email', 'emailaddress', 'studentemail'],
  guardianName: [
    'guardianname',
    'guardian_name',
    'parentname',
    'parent_name',
    'guardian',
    'fathername',
    'mothername'
  ],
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
  classBatchCode: [
    'classbatchcode',
    'batchcode',
    'batch',
    'class',
    'classcode',
    'classname',
    'batchname',
    'standard',
    'std',
    'grade',
    'course'
  ],
  admissionDate: ['admissiondate', 'admission_date', 'enrollmentdate', 'joiningdate'],
  notes: ['notes', 'remarks', 'comment']
};

const TEACHER_HEADER_ALIASES: Record<TeacherImportTargetField, readonly string[]> = {
  fullName: ['fullname', 'full_name', 'teachername', 'teacher_name', 'name'],
  email: ['email', 'emailaddress', 'teacheremail'],
  phone: ['phone', 'mobile', 'mobilenumber', 'contact', 'contactnumber', 'teacherphone', 'phonenumber'],
  qualification: ['qualification', 'degree', 'education', 'qual'],
  branchCodes: ['branchcodes', 'branchcode', 'branches', 'branch', 'branch_code', 'branch_codes']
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

function generateTempPassword(): string {
  return `KSPX-${crypto.randomBytes(5).toString('base64url')}`;
}

function parseClassBatchSpec(rawValue: string): { code: string; name: string } {
  const trimmed = rawValue.trim();
  const name = trimmed.slice(0, 140);
  const cleaned = trimmed
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 32);
  const code =
    cleaned ||
    `CLASS-${crypto.createHash('sha1').update(trimmed).digest('hex').slice(0, 8).toUpperCase()}`;
  return { code, name };
}

async function hashPasswordsInBatches(passwords: string[]): Promise<string[]> {
  const results: string[] = new Array(passwords.length);
  for (let i = 0; i < passwords.length; i += HASH_CONCURRENCY) {
    const slice = passwords.slice(i, i + HASH_CONCURRENCY);
    const hashed = await Promise.all(
      slice.map((pwd) => argon2.hash(pwd, { type: argon2.argon2id }))
    );
    for (let j = 0; j < hashed.length; j += 1) {
      results[i + j] = hashed[j]!;
    }
  }
  return results;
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

export function suggestColumnMapping(
  headers: readonly string[],
  importType: ImportType = 'STUDENT'
): Record<string, string> {
  const mapping: Record<string, string> = {};
  const usedTargets = new Set<string>();

  const targetFields =
    importType === 'TEACHER' ? TEACHER_IMPORT_TARGET_FIELDS : IMPORT_TARGET_FIELDS;
  const aliases = importType === 'TEACHER' ? TEACHER_HEADER_ALIASES : HEADER_ALIASES;

  for (const header of headers) {
    const normalized = normalizeHeaderKey(header);
    for (const target of targetFields) {
      if (usedTargets.has(target)) continue;
      const targetAliases = (aliases as Record<string, readonly string[]>)[target] ?? [];
      if (targetAliases.includes(normalized)) {
        mapping[target] = header;
        usedTargets.add(target);
        break;
      }
    }
  }

  return mapping;
}

function sanitizeColumnMapping(
  rawMapping?: Record<string, string>,
  importType: ImportType = 'STUDENT'
): Record<string, string> {
  if (!rawMapping) return {};
  const allowedSet = new Set<string>(
    importType === 'TEACHER' ? TEACHER_IMPORT_TARGET_FIELDS : IMPORT_TARGET_FIELDS
  );
  const clean: Record<string, string> = {};
  for (const [targetField, sourceHeader] of Object.entries(rawMapping)) {
    // Security: strictly ignore any disallowed internal keys (_id, role, instituteId, etc.)
    if (allowedSet.has(targetField) && typeof sourceHeader === 'string' && sourceHeader.trim()) {
      clean[targetField] = sourceHeader.trim();
    }
  }
  return clean;
}

function emptySummary(total: number) {
  return {
    total,
    valid: 0,
    invalid: 0,
    duplicate: 0,
    created: 0,
    updated: 0,
    skipped: 0,
    failed: 0,
    classesCreated: 0,
    studentCredentialsCreated: 0,
    parentCredentialsCreated: 0,
    teacherCredentialsCreated: 0
  };
}

async function evaluateStudentImportRows(params: {
  instituteId: string;
  branchId: string;
  actorRole: 'OWNER' | 'TEACHER';
  actorUserId: string;
  defaultClassBatchId?: string | null;
  rawRows: Record<string, string>[];
  columnMapping: Record<string, string>;
}): Promise<{
  evaluatedRows: IImportRowPreview[];
  summary: ReturnType<typeof emptySummary>;
  classesToCreate: Array<{ code: string; name: string }>;
}> {
  const [institute, existingStudents, branchBatches, teacherProfile] = await Promise.all([
    InstituteModel.findById(params.instituteId).lean(),
    StudentModel.find({ instituteId: params.instituteId })
      .select('_id studentCode fullName phone')
      .lean(),
    ClassBatchModel.find({
      instituteId: params.instituteId,
      branchId: params.branchId
    })
      .select('_id code name status')
      .lean(),
    params.actorRole === 'TEACHER'
      ? TeacherProfileModel.findOne({
          instituteId: params.instituteId,
          userId: params.actorUserId
        })
          .select('_id')
          .lean()
      : Promise.resolve(null)
  ]);

  let allowedTeacherBatchIds: Set<string> | null = null;
  if (params.actorRole === 'TEACHER') {
    allowedTeacherBatchIds = new Set<string>();
    if (params.defaultClassBatchId) {
      allowedTeacherBatchIds.add(params.defaultClassBatchId);
    }
    if (teacherProfile) {
      const assignments = await TeacherAssignmentModel.find({
        instituteId: params.instituteId,
        teacherId: teacherProfile._id,
        branchId: params.branchId,
        status: 'ACTIVE'
      })
        .select('classBatchId')
        .lean();
      for (const a of assignments) {
        allowedTeacherBatchIds.add(a.classBatchId.toString());
      }
    }
  }

  const strategy = institute?.settings?.duplicateMatchStrategy ?? 'CODE_OR_PHONE_NAME';
  const batchByCode = new Map(branchBatches.map((b) => [b.code.toUpperCase(), b]));
  const batchByName = new Map(branchBatches.map((b) => [b.name.trim().toLowerCase(), b]));

  const existingByCode = new Map<string, string>();
  const existingByNamePhone = new Map<string, string>();
  for (const st of existingStudents) {
    existingByCode.set(st.studentCode.toUpperCase(), st._id.toString());
    const namePhoneKey = `${st.fullName.trim().toLowerCase()}|${st.phone.replace(/\D/g, '')}`;
    existingByNamePhone.set(namePhoneKey, st._id.toString());
  }

  const seenCodesInFile = new Set<string>();
  const seenNamePhoneInFile = new Set<string>();
  const classesToCreateMap = new Map<string, { code: string; name: string }>();

  const summary = emptySummary(params.rawRows.length);

  const evaluatedRows: IImportRowPreview[] = params.rawRows.map((raw, idx) => {
    const rowNumber = idx + 2;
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
    const rawClassVal = getMapped('classBatchCode');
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

    let resolvedBatchCode: string | undefined;
    let resolvedBatchName: string | undefined;
    let needsAutoCreateClass = false;

    if (rawClassVal) {
      const parsedSpec = parseClassBatchSpec(rawClassVal);
      const matchedExisting =
        batchByCode.get(rawClassVal.toUpperCase()) ??
        batchByName.get(rawClassVal.toLowerCase()) ??
        batchByCode.get(parsedSpec.code);

      if (matchedExisting) {
        if (
          params.actorRole === 'TEACHER' &&
          allowedTeacherBatchIds &&
          !allowedTeacherBatchIds.has(matchedExisting._id.toString())
        ) {
          errors.push(`You are not assigned to class/batch "${rawClassVal}"`);
        } else {
          resolvedBatchCode = matchedExisting.code.toUpperCase();
          resolvedBatchName = matchedExisting.name;
          if (matchedExisting.status !== 'ACTIVE' && params.actorRole === 'TEACHER') {
            errors.push(`Class/Batch "${rawClassVal}" is not active`);
          }
        }
      } else if (params.actorRole === 'OWNER') {
        resolvedBatchCode = parsedSpec.code;
        resolvedBatchName = parsedSpec.name;
        needsAutoCreateClass = true;
      } else {
        errors.push(
          `Class/Batch "${rawClassVal}" not found. Teachers can only import into assigned batches (leave blank or unmap Class column to use selected batch).`
        );
      }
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
      ...(resolvedBatchCode ? { classBatchCode: resolvedBatchCode } : {}),
      ...(resolvedBatchName ? { classBatchName: resolvedBatchName } : {}),
      ...(admissionDateStr ? { admissionDate: admissionDateStr } : {}),
      ...(notes ? { notes } : {})
    };

    if (errors.length > 0) {
      summary.invalid += 1;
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
      summary.duplicate += 1;
      if (needsAutoCreateClass && matchedStudentId && resolvedBatchCode) {
        if (!classesToCreateMap.has(resolvedBatchCode)) {
          classesToCreateMap.set(resolvedBatchCode, {
            code: resolvedBatchCode,
            name: resolvedBatchName ?? resolvedBatchCode
          });
        }
      }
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

    if (needsAutoCreateClass && resolvedBatchCode) {
      if (!classesToCreateMap.has(resolvedBatchCode)) {
        classesToCreateMap.set(resolvedBatchCode, {
          code: resolvedBatchCode,
          name: resolvedBatchName ?? resolvedBatchCode
        });
      }
    }

    summary.valid += 1;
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
    summary,
    classesToCreate: Array.from(classesToCreateMap.values())
  };
}

async function evaluateTeacherImportRows(params: {
  instituteId: string;
  rawRows: Record<string, string>[];
  columnMapping: Record<string, string>;
}): Promise<{
  evaluatedRows: IImportRowPreview[];
  summary: ReturnType<typeof emptySummary>;
}> {
  const [branches, existingTeachers, existingUsers] = await Promise.all([
    BranchModel.find({ instituteId: params.instituteId, status: 'ACTIVE' })
      .select('_id code name')
      .lean(),
    TeacherProfileModel.find({ instituteId: params.instituteId })
      .select('_id userId')
      .lean(),
    UserModel.find({ email: { $exists: true, $ne: null } })
      .select('_id email instituteId role')
      .lean()
  ]);

  const branchByCode = new Map(branches.map((b) => [b.code.toUpperCase(), b]));
  const teacherProfileByUserId = new Map(
    existingTeachers.map((t) => [t.userId.toString(), t._id.toString()])
  );
  const userByEmail = new Map<
    string,
    { id: string; instituteId: string | null; role: string }
  >();
  for (const u of existingUsers) {
    if (u.email) {
      userByEmail.set(u.email.toLowerCase(), {
        id: u._id.toString(),
        instituteId: u.instituteId ? u.instituteId.toString() : null,
        role: u.role
      });
    }
  }

  const seenEmailsInFile = new Set<string>();
  const summary = emptySummary(params.rawRows.length);

  const evaluatedRows: IImportRowPreview[] = params.rawRows.map((raw, idx) => {
    const rowNumber = idx + 2;
    const getMapped = (field: TeacherImportTargetField): string => {
      const sourceCol = params.columnMapping[field];
      return sourceCol ? (raw[sourceCol] ?? '').trim() : '';
    };

    const fullName = getMapped('fullName');
    const emailRaw = getMapped('email');
    const email = emailRaw ? normalizeEmail(emailRaw) : '';
    const phoneRaw = getMapped('phone');
    const phone = phoneRaw ? normalizePhone(phoneRaw) : undefined;
    const qualification = getMapped('qualification') || undefined;
    const branchCodesRaw = getMapped('branchCodes');
    const branchCodeList = branchCodesRaw
      ? branchCodesRaw
          .split(/[;,|]+/)
          .map((c) => c.trim().toUpperCase())
          .filter(Boolean)
      : [];

    const errors: string[] = [];
    if (fullName.length < 2) errors.push('Missing or too-short teacher fullName');
    if (!email || !isValidEmail(email)) errors.push('Invalid or missing teacher email');
    if (phone && !isValidPhone(phone)) errors.push('Invalid teacher phone number');

    for (const code of branchCodeList) {
      if (!branchByCode.has(code)) {
        errors.push(`Active branch code "${code}" not found in institute`);
      }
    }

    const existingUser = email ? userByEmail.get(email) : undefined;
    if (
      existingUser &&
      (existingUser.instituteId !== params.instituteId || existingUser.role !== 'TEACHER')
    ) {
      errors.push(`Email ${email} is already claimed by another account`);
    }

    const normalized = {
      fullName,
      email,
      ...(phone ? { phone } : {}),
      ...(qualification ? { qualification } : {}),
      ...(branchCodeList.length > 0 ? { branchCodes: branchCodeList.join(',') } : {})
    };

    if (errors.length > 0) {
      summary.invalid += 1;
      return {
        rowNumber,
        raw,
        normalized,
        status: 'INVALID',
        rowErrors: errors
      };
    }

    let duplicateReason: string | undefined;
    let matchedTeacherId: string | undefined;
    if (existingUser && existingUser.instituteId === params.instituteId) {
      duplicateReason = `Matches existing teacher ${email}`;
      matchedTeacherId = teacherProfileByUserId.get(existingUser.id);
    } else if (seenEmailsInFile.has(email)) {
      duplicateReason = `Duplicate email ${email} within uploaded file`;
    }

    seenEmailsInFile.add(email);

    if (duplicateReason) {
      summary.duplicate += 1;
      return {
        rowNumber,
        raw,
        normalized,
        status: 'DUPLICATE',
        rowErrors: [],
        duplicateReason,
        matchedTeacherId
      };
    }

    summary.valid += 1;
    return {
      rowNumber,
      raw,
      normalized,
      status: 'VALID',
      rowErrors: []
    };
  });

  return { evaluatedRows, summary };
}

export async function generateImportTemplate(
  format: 'csv' | 'xlsx',
  importType: ImportType = 'STUDENT'
): Promise<{
  contentType: string;
  fileName: string;
  data: Buffer | string;
}> {
  if (importType === 'TEACHER') {
    const headers = [...TEACHER_IMPORT_TARGET_FIELDS];
    const sampleRow = [
      'Prof. Neha Sample',
      'neha.sample@keyspex.test',
      '+919822001122',
      'M.Sc Physics',
      ''
    ];

    if (format === 'csv') {
      return {
        contentType: 'text/csv; charset=utf-8',
        fileName: 'keyspex-teacher-import-template.csv',
        data: buildSafeCsv(headers, [sampleRow])
      };
    }

    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('Teachers');
    sheet.addRow(headers);
    sheet.addRow(sampleRow);
    const arrayBuf = await workbook.xlsx.writeBuffer();
    return {
      contentType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      fileName: 'keyspex-teacher-import-template.xlsx',
      data: Buffer.from(arrayBuf)
    };
  }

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
  actorRole?: 'OWNER' | 'TEACHER';
  importType?: ImportType;
  branchId: string;
  defaultClassBatchId?: string;
  mode: 'TEMPLATE' | 'FLEXIBLE_MAPPING';
  importBehavior?: 'CREATE_ONLY' | 'UPDATE_EXISTING';
  columnMapping?: Record<string, string>;
  file: { buffer: Buffer; originalname: string; mimetype: string };
}) {
  const importType: ImportType = params.importType ?? 'STUDENT';
  const actorRole = params.actorRole ?? 'OWNER';

  if (actorRole === 'TEACHER' && importType !== 'STUDENT') {
    throw new AppError(403, 'FORBIDDEN', 'Teachers can only import student rosters');
  }

  await assertInstituteBranch(params.instituteId, params.branchId, { requireActive: true });

  if (importType === 'STUDENT' && params.defaultClassBatchId) {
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

  const suggested = suggestColumnMapping(headers, importType);
  const custom = sanitizeColumnMapping(params.columnMapping, importType);
  const effectiveMapping = Object.keys(custom).length > 0 ? custom : suggested;

  let evaluatedRows: IImportRowPreview[];
  let summary: ReturnType<typeof emptySummary>;
  let classesToCreate: Array<{ code: string; name: string }> = [];

  if (importType === 'TEACHER') {
    const res = await evaluateTeacherImportRows({
      instituteId: params.instituteId,
      rawRows: rows,
      columnMapping: effectiveMapping
    });
    evaluatedRows = res.evaluatedRows;
    summary = res.summary;
  } else {
    const res = await evaluateStudentImportRows({
      instituteId: params.instituteId,
      branchId: params.branchId,
      actorRole,
      actorUserId: params.actorUserId,
      defaultClassBatchId: params.defaultClassBatchId,
      rawRows: rows,
      columnMapping: effectiveMapping
    });
    evaluatedRows = res.evaluatedRows;
    summary = res.summary;
    classesToCreate = res.classesToCreate;
  }

  const job = await ImportJobModel.create({
    instituteId: params.instituteId,
    branchId: params.branchId,
    defaultClassBatchId: importType === 'STUDENT' ? params.defaultClassBatchId ?? null : null,
    createdByUserId: params.actorUserId,
    actorRole,
    importType,
    mode: params.mode,
    importBehavior: params.importBehavior ?? 'CREATE_ONLY',
    fileName: params.file.originalname,
    mimeType: params.file.mimetype,
    status: 'PREVIEW',
    detectedHeaders: headers,
    columnMapping: effectiveMapping,
    classesToCreate,
    rows: evaluatedRows,
    summary
  });

  return {
    jobId: job._id.toString(),
    importType: job.importType,
    status: job.status,
    mode: job.mode,
    importBehavior: job.importBehavior,
    detectedHeaders: job.detectedHeaders,
    suggestedMapping: suggested,
    columnMapping: job.columnMapping,
    classesToCreate: job.classesToCreate ?? [],
    summary: job.summary,
    rows: job.rows
  };
}

function assertJobAccess(
  job: { createdByUserId: mongoose.Types.ObjectId; importType: ImportType },
  actorRole: 'OWNER' | 'TEACHER',
  actorUserId: string
) {
  if (actorRole === 'TEACHER') {
    if (job.importType !== 'STUDENT' || job.createdByUserId.toString() !== actorUserId) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have access to this import job');
    }
  }
}

export async function updateImportMapping(params: {
  instituteId: string;
  actorUserId?: string;
  actorRole?: 'OWNER' | 'TEACHER';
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
  assertJobAccess(job, params.actorRole ?? 'OWNER', params.actorUserId ?? '');
  if (job.status !== 'PREVIEW') {
    throw new AppError(409, 'IMPORT_ALREADY_FINALIZED', 'Import job has already been finalized');
  }

  const cleanMapping = sanitizeColumnMapping(params.columnMapping, job.importType);
  const rawRows = job.rows.map((r) => r.raw);

  let evaluatedRows: IImportRowPreview[];
  let summary: ReturnType<typeof emptySummary>;
  let classesToCreate: Array<{ code: string; name: string }> = [];

  if (job.importType === 'TEACHER') {
    const res = await evaluateTeacherImportRows({
      instituteId: params.instituteId,
      rawRows,
      columnMapping: cleanMapping
    });
    evaluatedRows = res.evaluatedRows;
    summary = res.summary;
  } else {
    const res = await evaluateStudentImportRows({
      instituteId: params.instituteId,
      branchId: job.branchId.toString(),
      actorRole: params.actorRole ?? job.actorRole ?? 'OWNER',
      actorUserId: params.actorUserId ?? job.createdByUserId.toString(),
      defaultClassBatchId: job.defaultClassBatchId ? job.defaultClassBatchId.toString() : null,
      rawRows,
      columnMapping: cleanMapping
    });
    evaluatedRows = res.evaluatedRows;
    summary = res.summary;
    classesToCreate = res.classesToCreate;
  }

  job.columnMapping = cleanMapping;
  if (params.importBehavior) {
    job.importBehavior = params.importBehavior;
  }
  job.classesToCreate = classesToCreate;
  job.rows = evaluatedRows;
  job.summary = summary;
  await job.save();

  return {
    jobId: job._id.toString(),
    importType: job.importType,
    status: job.status,
    mode: job.mode,
    importBehavior: job.importBehavior,
    detectedHeaders: job.detectedHeaders,
    columnMapping: job.columnMapping,
    classesToCreate: job.classesToCreate ?? [],
    summary: job.summary,
    rows: job.rows
  };
}

async function reserveSequentialCodes(params: {
  instituteId: string;
  fieldPath: 'settings.studentCodeNextSeq' | 'settings.parentCodeNextSeq' | 'settings.teacherCodeNextSeq';
  usedSet: Set<string>;
  count: number;
  buildCandidate: (prefix: string, seq: number) => string;
  session?: mongoose.ClientSession | null;
}): Promise<string[]> {
  if (params.count <= 0) return [];
  const results: string[] = [];
  // Fetch institute once and increment atomically in chunks until we have `count` unused codes
  while (results.length < params.count) {
    const remaining = params.count - results.length;
    const institute = await InstituteModel.findByIdAndUpdate(
      params.instituteId,
      { $inc: { [params.fieldPath]: remaining } },
      { session: params.session ?? undefined, returnDocument: 'before' }
    ).lean();

    if (!institute) {
      throw new AppError(404, 'INSTITUTE_NOT_FOUND', 'Institute not found');
    }

    const prefix = institute.settings?.studentCodePrefix || 'KSPX';
    const startSeq =
      params.fieldPath === 'settings.studentCodeNextSeq'
        ? institute.settings?.studentCodeNextSeq ?? 1
        : params.fieldPath === 'settings.parentCodeNextSeq'
          ? institute.settings?.parentCodeNextSeq ?? 1
          : institute.settings?.teacherCodeNextSeq ?? 1;

    for (let offset = 0; offset < remaining; offset += 1) {
      const candidate = params.buildCandidate(prefix, startSeq + offset);
      if (!params.usedSet.has(candidate)) {
        params.usedSet.add(candidate);
        results.push(candidate);
      }
    }
  }
  return results;
}

export async function confirmImportJob(params: {
  instituteId: string;
  actorUserId: string;
  actorRole?: 'OWNER' | 'TEACHER';
  jobId: string;
  idempotencyKey?: string;
}) {
  assertValidObjectId(params.jobId, 'jobId');
  const actorRole = params.actorRole ?? 'OWNER';

  const preCheckJob = await ImportJobModel.findOne({
    _id: params.jobId,
    instituteId: params.instituteId
  })
    .select('createdByUserId importType status rows importBehavior')
    .lean();

  if (!preCheckJob) {
    throw new AppError(404, 'IMPORT_JOB_NOT_FOUND', 'Import job not found');
  }
  assertJobAccess(preCheckJob, actorRole, params.actorUserId);

  return runIdempotent({
    instituteId: params.instituteId,
    scope: `${preCheckJob.importType}_IMPORT_CONFIRM`,
    idempotencyKey: params.idempotencyKey,
    payload: { jobId: params.jobId },
    execute: async () => {
      // Pre-generate & hash passwords outside the MongoDB write transaction in fast parallel chunks
      const validRowCount = preCheckJob.rows.filter((r) => r.status === 'VALID').length;
      const maxPasswordsNeeded =
        preCheckJob.importType === 'TEACHER' ? validRowCount : validRowCount * 2;
      const tempPasswordsPool = Array.from({ length: maxPasswordsNeeded }, () =>
        generateTempPassword()
      );
      const hashedPool = await hashPasswordsInBatches(tempPasswordsPool);
      const encryptedPool = tempPasswordsPool.map((p) => encryptCredentialSecret(p));
      let poolCursor = 0;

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
            importType: job.importType,
            status: job.status,
            classesToCreate: job.classesToCreate ?? [],
            summary: job.summary,
            rows: job.rows
          };
        }

        await assertInstituteBranch(params.instituteId, job.branchId.toString(), {
          requireActive: true,
          session
        });

        let created = 0;
        let updated = 0;
        let skipped = 0;
        let failed = 0;
        let classesCreated = 0;
        let studentCredentialsCreated = 0;
        let parentCredentialsCreated = 0;
        let teacherCredentialsCreated = 0;
        const provisionedUserIds: string[] = [];

        if (job.importType === 'TEACHER') {
          const [activeBranches, existingLoginDocs] = await Promise.all([
            BranchModel.find({ instituteId: params.instituteId, status: 'ACTIVE' })
              .select('_id code')
              .session(session)
              .lean(),
            UserModel.find({ loginId: { $exists: true, $ne: null } })
              .select('loginId')
              .session(session)
              .lean()
          ]);
          const branchByCode = new Map(activeBranches.map((b) => [b.code.toUpperCase(), b._id]));
          const usedLoginIds = new Set(
            existingLoginDocs.map((u) => u.loginId?.toUpperCase()).filter(Boolean) as string[]
          );

          const validTeacherRows = job.rows.filter((r) => r.status === 'VALID');
          const allocatedTeacherLoginIds = await reserveSequentialCodes({
            instituteId: params.instituteId,
            fieldPath: 'settings.teacherCodeNextSeq',
            usedSet: usedLoginIds,
            count: validTeacherRows.length,
            buildCandidate: (prefix, seq) => `${prefix}-T-${String(seq).padStart(4, '0')}`,
            session
          });
          let teacherCodeIdx = 0;

          const teacherUsersToInsert: Array<Record<string, unknown>> = [];
          const teacherProfilesToInsert: Array<Record<string, unknown>> = [];

          for (const row of job.rows) {
            if (row.status === 'INVALID') {
              failed += 1;
              continue;
            }

            const rowBranchIds = row.normalized.branchCodes
              ? row.normalized.branchCodes
                  .split(',')
                  .map((c) => branchByCode.get(c.trim().toUpperCase()))
                  .filter((id): id is NonNullable<typeof id> => Boolean(id))
              : [job.branchId];
            const finalBranchIds = rowBranchIds.length > 0 ? rowBranchIds : [job.branchId];

            if (row.status === 'DUPLICATE') {
              if (job.importBehavior === 'UPDATE_EXISTING' && row.matchedTeacherId) {
                const profile = await TeacherProfileModel.findOne({
                  _id: row.matchedTeacherId,
                  instituteId: params.instituteId
                }).session(session);
                if (profile) {
                  profile.branchIds = finalBranchIds;
                  if (row.normalized.qualification) {
                    profile.qualification = row.normalized.qualification;
                  }
                  await profile.save(session ? { session } : undefined);

                  await UserModel.updateOne(
                    { _id: profile.userId, instituteId: params.instituteId },
                    {
                      $set: {
                        name: row.normalized.fullName!,
                        ...(row.normalized.phone ? { phone: row.normalized.phone } : {})
                      }
                    },
                    session ? { session } : undefined
                  );
                  updated += 1;
                } else {
                  skipped += 1;
                }
              } else {
                skipped += 1;
              }
              continue;
            }

            const loginId = allocatedTeacherLoginIds[teacherCodeIdx++]!;
            const idx = poolCursor++;
            const userId = new mongoose.Types.ObjectId();

            teacherUsersToInsert.push({
              _id: userId,
              name: row.normalized.fullName!,
              email: row.normalized.email!,
              loginId,
              phone: row.normalized.phone,
              passwordHash: hashedPool[idx]!,
              encryptedPassword: encryptedPool[idx]!,
              role: 'TEACHER',
              instituteId: params.instituteId,
              status: 'ACTIVE',
              mustChangePassword: true
            });

            teacherProfilesToInsert.push({
              instituteId: params.instituteId,
              userId,
              branchIds: finalBranchIds,
              qualification: row.normalized.qualification,
              status: 'ACTIVE'
            });

            provisionedUserIds.push(userId.toString());
            teacherCredentialsCreated += 1;
            created += 1;
          }

          if (teacherUsersToInsert.length > 0) {
            await UserModel.insertMany(teacherUsersToInsert, session ? { session } : {});
            await TeacherProfileModel.insertMany(teacherProfilesToInsert, session ? { session } : {});
          }
        } else {
          // STUDENT (+ PARENT) import with batch inserts and unique credentials
          const [instituteDoc, branchBatches, existingUsers, existingStudents] = await Promise.all([
            InstituteModel.findById(params.instituteId)
              .select('settings.studentCodePrefix')
              .session(session)
              .lean(),
            ClassBatchModel.find({
              instituteId: params.instituteId,
              branchId: job.branchId
            })
              .session(session)
              .lean(),
            UserModel.find({})
              .select('_id loginId email phone role instituteId')
              .session(session)
              .lean(),
            StudentModel.find({ instituteId: params.instituteId })
              .select('studentCode')
              .session(session)
              .lean()
          ]);

          const institutePrefix = (instituteDoc?.settings?.studentCodePrefix || 'KSPX')
            .trim()
            .toUpperCase();
          const batchByCode = new Map(branchBatches.map((b) => [b.code.toUpperCase(), b._id]));
          const batchByName = new Map(
            branchBatches.map((b) => [b.name.trim().toLowerCase(), b._id])
          );
          const batchCodeById = new Map(
            branchBatches.map((b) => [b._id.toString(), b.code.toUpperCase()])
          );
          const batchStatusById = new Map(
            branchBatches.map((b) => [b._id.toString(), b.status])
          );

          // Auto-create (or reactivate) any class mentioned in CSV/XLSX that is missing in this branch
          const batchesToCreateMap = new Map<
            string,
            {
              instituteId: mongoose.Types.ObjectId;
              branchId: mongoose.Types.ObjectId;
              code: string;
              name: string;
              status: 'ACTIVE';
            }
          >();
          const batchesToReactivateIds = new Set<string>();

          for (const row of job.rows) {
            const willPersist =
              row.status === 'VALID' ||
              (row.status === 'DUPLICATE' &&
                job.importBehavior === 'UPDATE_EXISTING' &&
                Boolean(row.matchedStudentId));
            if (!willPersist || !row.normalized.classBatchCode) continue;

            const codeUpper = row.normalized.classBatchCode.toUpperCase();
            const rawNameLower = row.normalized.classBatchName?.trim().toLowerCase();
            const existingBatchId =
              batchByCode.get(codeUpper) ?? (rawNameLower ? batchByName.get(rawNameLower) : undefined);

            if (existingBatchId) {
              if (batchStatusById.get(existingBatchId.toString()) !== 'ACTIVE') {
                batchesToReactivateIds.add(existingBatchId.toString());
              }
            } else if (job.actorRole === 'OWNER' && !batchesToCreateMap.has(codeUpper)) {
              batchesToCreateMap.set(codeUpper, {
                instituteId: job.instituteId,
                branchId: job.branchId,
                code: codeUpper,
                name: (row.normalized.classBatchName?.trim() || codeUpper).slice(0, 140),
                status: 'ACTIVE'
              });
            }
          }

          if (batchesToReactivateIds.size > 0) {
            await ClassBatchModel.updateMany(
              {
                _id: { $in: Array.from(batchesToReactivateIds) },
                instituteId: params.instituteId
              },
              { $set: { status: 'ACTIVE' } },
              session ? { session } : undefined
            );
          }

          if (batchesToCreateMap.size > 0) {
            const createdBatches = await ClassBatchModel.insertMany(
              Array.from(batchesToCreateMap.values()),
              session ? { session } : {}
            );
            for (const b of createdBatches) {
              batchByCode.set(b.code.toUpperCase(), b._id);
              batchByName.set(b.name.trim().toLowerCase(), b._id);
              batchCodeById.set(b._id.toString(), b.code.toUpperCase());
            }
            classesCreated = createdBatches.length;
          }
          const usedLoginIds = new Set(
            existingUsers.map((u) => u.loginId?.toUpperCase()).filter(Boolean) as string[]
          );
          const usedEmails = new Set(
            existingUsers.map((u) => u.email?.toLowerCase()).filter(Boolean) as string[]
          );
          const usedStudentCodes = new Set(
            existingStudents.map((s) => s.studentCode.toUpperCase())
          );

          const parentByNormPhone = new Map<
            string,
            { _id: mongoose.Types.ObjectId; loginId?: string }
          >();
          for (const u of existingUsers) {
            if (
              u.role === 'PARENT' &&
              u.instituteId?.toString() === params.instituteId &&
              u.phone
            ) {
              const norm = normalizeCanonicalPhone(u.phone);
              if (norm) parentByNormPhone.set(norm, { _id: u._id, loginId: u.loginId });
            }
          }

          const validRows = job.rows.filter((r) => r.status === 'VALID');
          const resolveRowBatchId = (row: (typeof job.rows)[number]) =>
            row.normalized.classBatchCode
              ? batchByCode.get(row.normalized.classBatchCode.toUpperCase()) ??
                (row.normalized.classBatchName
                  ? batchByName.get(row.normalized.classBatchName.trim().toLowerCase())
                  : undefined) ??
                null
              : job.defaultClassBatchId ?? null;

          const unassignedRowsNeedingCode = validRows.filter((r) => {
            if (r.normalized.studentCode) return false;
            const resolvedId = resolveRowBatchId(r);
            return !resolvedId || !batchCodeById.has(resolvedId.toString());
          }).length;

          const allocatedUnassignedStudentCodes = await reserveSequentialCodes({
            instituteId: params.instituteId,
            fieldPath: 'settings.studentCodeNextSeq',
            usedSet: usedStudentCodes,
            count: unassignedRowsNeedingCode,
            buildCandidate: (prefix, seq) => `${prefix}-${String(seq).padStart(4, '0')}`,
            session
          });
          const classSeqByBase = new Map<string, number>();

          // Count unique new parent phones in validRows so we can reserve all Parent loginIds in 1 call
          const tempSeenGuardianPhones = new Set(parentByNormPhone.keys());
          let newParentAccountsNeeded = 0;
          for (const r of validRows) {
            const norm = normalizeCanonicalPhone(r.normalized.guardianPhone ?? '');
            if (!norm) {
              newParentAccountsNeeded += 1;
            } else if (!tempSeenGuardianPhones.has(norm)) {
              tempSeenGuardianPhones.add(norm);
              newParentAccountsNeeded += 1;
            }
          }

          const allocatedParentLoginIds = await reserveSequentialCodes({
            instituteId: params.instituteId,
            fieldPath: 'settings.parentCodeNextSeq',
            usedSet: usedLoginIds,
            count: newParentAccountsNeeded,
            buildCandidate: (prefix, seq) => `${prefix}-P-${String(seq).padStart(4, '0')}`,
            session
          });

          let studentCodeIdx = 0;
          let parentCodeIdx = 0;

          const usersToInsert: Array<Record<string, unknown>> = [];
          const studentsToInsert: Array<Record<string, unknown>> = [];
          const guardianLinksToInsert: Array<Record<string, unknown>> = [];

          for (const row of job.rows) {
            if (row.status === 'INVALID') {
              failed += 1;
              continue;
            }

            if (row.status === 'DUPLICATE') {
              if (job.importBehavior === 'UPDATE_EXISTING' && row.matchedStudentId) {
                const targetBatchId = row.normalized.classBatchCode
                  ? batchByCode.get(row.normalized.classBatchCode.toUpperCase()) ??
                    (row.normalized.classBatchName
                      ? batchByName.get(row.normalized.classBatchName.trim().toLowerCase())
                      : undefined)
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

            const batchId = resolveRowBatchId(row);
            const targetClassCode = batchId ? batchCodeById.get(batchId.toString()) : undefined;

            let studentCode: string;
            if (row.normalized.studentCode) {
              studentCode = row.normalized.studentCode.toUpperCase();
            } else if (targetClassCode) {
              const basePrefix = buildClassStudentCodeBase(institutePrefix, targetClassCode);
              let seq = classSeqByBase.get(basePrefix);
              if (seq === undefined) {
                seq = getNextSequenceForBase(basePrefix, usedStudentCodes);
              }
              let candidate = formatClassStudentCode(basePrefix, seq);
              while (usedStudentCodes.has(candidate)) {
                seq += 1;
                candidate = formatClassStudentCode(basePrefix, seq);
              }
              classSeqByBase.set(basePrefix, seq + 1);
              studentCode = candidate;
            } else {
              studentCode = allocatedUnassignedStudentCodes[studentCodeIdx++]!;
            }
            usedStudentCodes.add(studentCode);

            const admissionDate = row.normalized.admissionDate
              ? new Date(row.normalized.admissionDate)
              : new Date();

            let studentLoginId = studentCode;
            if (usedLoginIds.has(studentLoginId)) {
              studentLoginId = `${studentCode}-${params.instituteId.slice(-4).toUpperCase()}`;
            }
            if (usedLoginIds.has(studentLoginId)) {
              studentLoginId = `${studentCode}-${crypto.randomBytes(2).toString('hex').toUpperCase()}`;
            }
            usedLoginIds.add(studentLoginId);

            let safeStudentEmail: string | undefined;
            if (row.normalized.email && !usedEmails.has(row.normalized.email.toLowerCase())) {
              safeStudentEmail = row.normalized.email.toLowerCase();
              usedEmails.add(safeStudentEmail);
            }

            const sIdx = poolCursor++;
            const studentUserId = new mongoose.Types.ObjectId();
            const studentId = new mongoose.Types.ObjectId();

            usersToInsert.push({
              _id: studentUserId,
              name: row.normalized.fullName!,
              loginId: studentLoginId,
              ...(safeStudentEmail ? { email: safeStudentEmail } : {}),
              phone: row.normalized.phone!,
              passwordHash: hashedPool[sIdx]!,
              encryptedPassword: encryptedPool[sIdx]!,
              role: 'STUDENT',
              instituteId: params.instituteId,
              status: 'ACTIVE',
              mustChangePassword: true
            });
            provisionedUserIds.push(studentUserId.toString());
            studentCredentialsCreated += 1;

            studentsToInsert.push({
              _id: studentId,
              instituteId: params.instituteId,
              branchId: job.branchId,
              classBatchId: batchId,
              userId: studentUserId,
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
            });

            const normGuardianPhone = normalizeCanonicalPhone(row.normalized.guardianPhone!);
            let parentRef = normGuardianPhone
              ? parentByNormPhone.get(normGuardianPhone)
              : undefined;

            if (!parentRef) {
              const parentLoginId = allocatedParentLoginIds[parentCodeIdx++]!;
              const pIdx = poolCursor++;
              const parentUserId = new mongoose.Types.ObjectId();

              usersToInsert.push({
                _id: parentUserId,
                name: row.normalized.guardianName!,
                loginId: parentLoginId,
                phone: normGuardianPhone || row.normalized.guardianPhone!,
                passwordHash: hashedPool[pIdx]!,
                encryptedPassword: encryptedPool[pIdx]!,
                role: 'PARENT',
                instituteId: params.instituteId,
                status: 'ACTIVE',
                mustChangePassword: true
              });

              parentRef = { _id: parentUserId, loginId: parentLoginId };
              if (normGuardianPhone) {
                parentByNormPhone.set(normGuardianPhone, parentRef);
              }
              provisionedUserIds.push(parentUserId.toString());
              parentCredentialsCreated += 1;
            }

            guardianLinksToInsert.push({
              instituteId: params.instituteId,
              parentUserId: parentRef._id,
              studentId,
              relationship: row.normalized.guardianRelation?.trim() || 'Guardian',
              verifiedAt: new Date(),
              status: 'ACTIVE'
            });

            created += 1;
          }

          if (usersToInsert.length > 0) {
            await UserModel.insertMany(usersToInsert, session ? { session } : {});
          }
          if (studentsToInsert.length > 0) {
            await StudentModel.insertMany(studentsToInsert, session ? { session } : {});
          }
          if (guardianLinksToInsert.length > 0) {
            await GuardianLinkModel.insertMany(guardianLinksToInsert, session ? { session } : {});
          }
        }

        job.status = 'CONFIRMED';
        job.confirmedAt = new Date();
        job.provisionedUserIds = provisionedUserIds;
        job.summary = {
          ...job.summary,
          created,
          updated,
          skipped,
          failed,
          classesCreated,
          studentCredentialsCreated,
          parentCredentialsCreated,
          teacherCredentialsCreated
        };
        await job.save({ session: session ?? undefined });

        await recordAuditLog({
          instituteId: params.instituteId,
          branchId: job.branchId.toString(),
          actorUserId: params.actorUserId,
          actorRole,
          action:
            job.importType === 'TEACHER'
              ? 'TEACHER_IMPORT_CONFIRMED'
              : 'STUDENT_IMPORT_CONFIRMED',
          targetType: 'ImportJob',
          targetId: job._id.toString(),
          metadata: {
            importType: job.importType,
            created,
            updated,
            skipped,
            failed,
            classesCreated,
            studentCredentialsCreated,
            parentCredentialsCreated,
            teacherCredentialsCreated
          },
          session
        });

        return {
          jobId: job._id.toString(),
          importType: job.importType,
          status: job.status,
          classesToCreate: job.classesToCreate ?? [],
          summary: job.summary,
          rows: job.rows
        };
      });

      return { statusCode: 200, body: { success: true, data: result } };
    }
  });
}

export async function getImportJob(
  instituteId: string,
  jobId: string,
  actor?: { actorRole: 'OWNER' | 'TEACHER'; actorUserId: string }
) {
  assertValidObjectId(jobId, 'jobId');
  const job = await ImportJobModel.findOne({ _id: jobId, instituteId }).lean();
  if (!job) {
    throw new AppError(404, 'IMPORT_JOB_NOT_FOUND', 'Import job not found');
  }
  if (actor) {
    assertJobAccess(job, actor.actorRole, actor.actorUserId);
  }
  return {
    jobId: job._id.toString(),
    branchId: job.branchId.toString(),
    importType: job.importType,
    status: job.status,
    mode: job.mode,
    importBehavior: job.importBehavior,
    fileName: job.fileName,
    detectedHeaders: job.detectedHeaders,
    columnMapping: job.columnMapping,
    classesToCreate: job.classesToCreate ?? [],
    summary: job.summary,
    rows: job.rows,
    provisionedCount: job.provisionedUserIds?.length ?? 0,
    confirmedAt: job.confirmedAt?.toISOString()
  };
}

export async function buildImportErrorCsv(
  instituteId: string,
  jobId: string,
  actor?: { actorRole: 'OWNER' | 'TEACHER'; actorUserId: string }
): Promise<string> {
  const job = await getImportJob(instituteId, jobId, actor);
  if (job.importType === 'TEACHER') {
    const headers = ['RowNumber', 'Status', 'FullName', 'Email', 'Phone', 'Reasons'];
    const issueRows = job.rows
      .filter((r) => r.status !== 'VALID')
      .map((r) => [
        r.rowNumber,
        r.status,
        r.normalized.fullName ?? '',
        r.normalized.email ?? '',
        r.normalized.phone ?? '',
        r.status === 'DUPLICATE' ? r.duplicateReason ?? 'Duplicate' : r.rowErrors.join('; ')
      ]);
    return buildSafeCsv(headers, issueRows);
  }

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

/**
 * Owner-only export of credentials generated during a specific import job.
 */
export async function buildImportCredentialsCsv(params: {
  instituteId: string;
  actorUserId: string;
  jobId: string;
}): Promise<string> {
  assertValidObjectId(params.jobId, 'jobId');
  const job = await ImportJobModel.findOne({
    _id: params.jobId,
    instituteId: params.instituteId
  }).lean();

  if (!job) {
    throw new AppError(404, 'IMPORT_JOB_NOT_FOUND', 'Import job not found');
  }
  if (job.status !== 'CONFIRMED') {
    throw new AppError(409, 'IMPORT_NOT_CONFIRMED', 'Confirm the import before exporting credentials');
  }

  const userIds = job.provisionedUserIds ?? [];
  const users =
    userIds.length > 0
      ? await UserModel.find({
          _id: { $in: userIds },
          instituteId: params.instituteId,
          role: { $in: ['STUDENT', 'PARENT', 'TEACHER'] }
        })
          .select('+encryptedPassword')
          .sort({ role: 1, name: 1 })
          .lean()
      : [];

  const headers = [
    'Role',
    'Name',
    'Login ID',
    'Email',
    'Phone',
    'Password',
    'Must Change Password'
  ];

  const rows = users.map((u) => [
    u.role,
    u.name,
    u.loginId ?? u.email ?? '',
    u.email ?? '',
    u.phone ?? '',
    decryptCredentialSecret(u.encryptedPassword) ?? 'RESET_REQUIRED',
    u.mustChangePassword ? 'YES' : 'NO'
  ]);

  await recordAuditLog({
    instituteId: params.instituteId,
    branchId: job.branchId.toString(),
    actorUserId: params.actorUserId,
    actorRole: 'OWNER',
    action: 'IMPORT_CREDENTIALS_EXPORTED',
    targetType: 'ImportJob',
    targetId: job._id.toString(),
    metadata: { count: users.length }
  });

  return buildSafeCsv(headers, rows);
}
