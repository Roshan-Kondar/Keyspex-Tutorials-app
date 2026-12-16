import mongoose, { Schema, type Types } from 'mongoose';

export type ImportType = 'STUDENT' | 'TEACHER';

export interface IImportRowPreview {
  rowNumber: number;
  raw: Record<string, string>;
  normalized: {
    studentCode?: string;
    fullName?: string;
    phone?: string;
    email?: string;
    guardianName?: string;
    guardianPhone?: string;
    guardianRelation?: string;
    classBatchCode?: string;
    classBatchName?: string;
    admissionDate?: string;
    notes?: string;
    qualification?: string;
    branchCodes?: string;
  };
  status: 'VALID' | 'INVALID' | 'DUPLICATE';
  rowErrors: string[];
  duplicateReason?: string;
  matchedStudentId?: string;
  matchedTeacherId?: string;
}

export interface IImportJob {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId;
  branchId: Types.ObjectId;
  defaultClassBatchId?: Types.ObjectId | null;
  createdByUserId: Types.ObjectId;
  actorRole: 'OWNER' | 'TEACHER';
  importType: ImportType;
  mode: 'TEMPLATE' | 'FLEXIBLE_MAPPING';
  importBehavior: 'CREATE_ONLY' | 'UPDATE_EXISTING';
  fileName: string;
  mimeType: string;
  status: 'PREVIEW' | 'CONFIRMED' | 'FAILED';
  detectedHeaders: string[];
  columnMapping: Record<string, string>;
  classesToCreate?: Array<{ code: string; name: string }>;
  rows: IImportRowPreview[];
  provisionedUserIds: string[];
  summary: {
    total: number;
    valid: number;
    invalid: number;
    duplicate: number;
    created: number;
    updated: number;
    skipped: number;
    failed: number;
    classesCreated: number;
    studentCredentialsCreated: number;
    parentCredentialsCreated: number;
    teacherCredentialsCreated: number;
  };
  confirmedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const importRowPreviewSchema = new Schema<IImportRowPreview>(
  {
    rowNumber: { type: Number, required: true },
    raw: { type: Schema.Types.Mixed, default: {} },
    normalized: {
      studentCode: { type: String },
      fullName: { type: String },
      phone: { type: String },
      email: { type: String },
      guardianName: { type: String },
      guardianPhone: { type: String },
      guardianRelation: { type: String },
      classBatchCode: { type: String },
      classBatchName: { type: String },
      admissionDate: { type: String },
      notes: { type: String },
      qualification: { type: String },
      branchCodes: { type: String }
    },
    status: { type: String, enum: ['VALID', 'INVALID', 'DUPLICATE'], required: true },
    rowErrors: { type: [String], default: [] },
    duplicateReason: { type: String },
    matchedStudentId: { type: String },
    matchedTeacherId: { type: String }
  },
  { _id: false }
);

const importJobSchema = new Schema<IImportJob>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    defaultClassBatchId: { type: Schema.Types.ObjectId, ref: 'ClassBatch', default: null },
    createdByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    actorRole: {
      type: String,
      enum: ['OWNER', 'TEACHER'],
      default: 'OWNER',
      required: true
    },
    importType: {
      type: String,
      enum: ['STUDENT', 'TEACHER'],
      default: 'STUDENT',
      required: true
    },
    mode: {
      type: String,
      enum: ['TEMPLATE', 'FLEXIBLE_MAPPING'],
      required: true
    },
    importBehavior: {
      type: String,
      enum: ['CREATE_ONLY', 'UPDATE_EXISTING'],
      default: 'CREATE_ONLY',
      required: true
    },
    fileName: { type: String, required: true, trim: true, maxlength: 200 },
    mimeType: { type: String, required: true, trim: true, maxlength: 120 },
    status: {
      type: String,
      enum: ['PREVIEW', 'CONFIRMED', 'FAILED'],
      default: 'PREVIEW',
      required: true
    },
    detectedHeaders: [{ type: String }],
    columnMapping: { type: Schema.Types.Mixed, default: {} },
    classesToCreate: {
      type: [
        new Schema(
          {
            code: { type: String, required: true },
            name: { type: String, required: true }
          },
          { _id: false }
        )
      ],
      default: []
    },
    rows: { type: [importRowPreviewSchema], default: [] },
    provisionedUserIds: { type: [String], default: [] },
    summary: {
      total: { type: Number, default: 0 },
      valid: { type: Number, default: 0 },
      invalid: { type: Number, default: 0 },
      duplicate: { type: Number, default: 0 },
      created: { type: Number, default: 0 },
      updated: { type: Number, default: 0 },
      skipped: { type: Number, default: 0 },
      failed: { type: Number, default: 0 },
      classesCreated: { type: Number, default: 0 },
      studentCredentialsCreated: { type: Number, default: 0 },
      parentCredentialsCreated: { type: Number, default: 0 },
      teacherCredentialsCreated: { type: Number, default: 0 }
    },
    confirmedAt: { type: Date }
  },
  { timestamps: true }
);

importJobSchema.index({ instituteId: 1, createdAt: -1 });

export const ImportJobModel = mongoose.model<IImportJob>('ImportJob', importJobSchema);
