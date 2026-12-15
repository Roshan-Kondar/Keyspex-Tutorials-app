import mongoose, { Schema, type Types } from 'mongoose';

export const MATERIAL_TYPES = ['PDF', 'IMAGE', 'LINK', 'NOTE'] as const;
export type MaterialType = (typeof MATERIAL_TYPES)[number];

export interface IStudyMaterial {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId;
  branchId: Types.ObjectId;
  classBatchId: Types.ObjectId;
  subjectId: Types.ObjectId;
  teacherId?: Types.ObjectId | null;
  uploadedByUserId: Types.ObjectId;
  title: string;
  description?: string;
  materialType: MaterialType;
  externalUrl?: string;
  storageKey?: string;
  fileName?: string;
  mimeType?: string;
  fileSizeBytes?: number;
  contentText?: string;
  status: 'ACTIVE' | 'ARCHIVED';
  createdAt: Date;
  updatedAt: Date;
}

const studyMaterialSchema = new Schema<IStudyMaterial>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    classBatchId: {
      type: Schema.Types.ObjectId,
      ref: 'ClassBatch',
      required: true,
      index: true
    },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true, index: true },
    teacherId: { type: Schema.Types.ObjectId, ref: 'TeacherProfile', default: null },
    uploadedByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 1000 },
    materialType: { type: String, enum: MATERIAL_TYPES, required: true },
    externalUrl: { type: String, trim: true, maxlength: 1000 },
    storageKey: { type: String, trim: true, maxlength: 300 },
    fileName: { type: String, trim: true, maxlength: 200 },
    mimeType: { type: String, trim: true, maxlength: 100 },
    fileSizeBytes: { type: Number, min: 0 },
    contentText: { type: String, trim: true, maxlength: 5000 },
    status: { type: String, enum: ['ACTIVE', 'ARCHIVED'], default: 'ACTIVE', required: true }
  },
  { timestamps: true }
);

studyMaterialSchema.index({ instituteId: 1, branchId: 1, classBatchId: 1, status: 1, createdAt: -1 });
studyMaterialSchema.index({ instituteId: 1, subjectId: 1, materialType: 1 });

export const StudyMaterialModel = mongoose.model<IStudyMaterial>(
  'StudyMaterial',
  studyMaterialSchema
);