import mongoose, { Schema, type Types } from 'mongoose';

export const EXAM_TYPES = ['CLASS_TEST', 'QUIZ', 'MIDTERM', 'FINAL', 'ASSIGNMENT'] as const;
export type ExamType = (typeof EXAM_TYPES)[number];

export const ASSESSMENT_STATUSES = ['DRAFT', 'PUBLISHED', 'ARCHIVED'] as const;
export type AssessmentStatus = (typeof ASSESSMENT_STATUSES)[number];

export interface IAssessment {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId;
  branchId: Types.ObjectId;
  classBatchId: Types.ObjectId;
  subjectId: Types.ObjectId;
  teacherId?: Types.ObjectId | null;
  title: string;
  examType: ExamType;
  examDate: Date;
  maxMarks: number;
  passingMarks?: number;
  remarks?: string;
  status: AssessmentStatus;
  createdByUserId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const assessmentSchema = new Schema<IAssessment>(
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
    title: { type: String, required: true, trim: true, maxlength: 140 },
    examType: { type: String, enum: EXAM_TYPES, default: 'CLASS_TEST', required: true },
    examDate: { type: Date, required: true, index: true },
    maxMarks: { type: Number, required: true, min: 1, max: 10000 },
    passingMarks: { type: Number, min: 0, max: 10000 },
    remarks: { type: String, trim: true, maxlength: 400 },
    status: { type: String, enum: ASSESSMENT_STATUSES, default: 'PUBLISHED', required: true },
    createdByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true }
  },
  { timestamps: true }
);

assessmentSchema.index({ instituteId: 1, classBatchId: 1, status: 1, examDate: -1 });
assessmentSchema.index({ instituteId: 1, subjectId: 1, examDate: -1 });

export const AssessmentModel = mongoose.model<IAssessment>('Assessment', assessmentSchema);