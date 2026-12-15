import mongoose, { Schema, type Types } from 'mongoose';

export const FEEDBACK_CATEGORIES = ['ACADEMIC', 'BEHAVIOR', 'ATTENDANCE', 'GENERAL'] as const;
export type FeedbackCategory = (typeof FEEDBACK_CATEGORIES)[number];

export const FEEDBACK_SENTIMENTS = ['POSITIVE', 'NEUTRAL', 'NEEDS_ATTENTION'] as const;
export type FeedbackSentiment = (typeof FEEDBACK_SENTIMENTS)[number];

export const FEEDBACK_VISIBILITIES = ['PARENT_ONLY', 'PARENT_AND_STUDENT'] as const;
export type FeedbackVisibility = (typeof FEEDBACK_VISIBILITIES)[number];

export interface IStudentFeedback {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId;
  branchId: Types.ObjectId;
  studentId: Types.ObjectId;
  classBatchId?: Types.ObjectId | null;
  subjectId?: Types.ObjectId | null;
  teacherId?: Types.ObjectId | null;
  authorUserId: Types.ObjectId;
  authorRole: 'OWNER' | 'TEACHER';
  periodLabel?: string;
  category: FeedbackCategory;
  sentiment: FeedbackSentiment;
  ratings?: {
    discipline?: number;
    participation?: number;
    homework?: number;
  };
  title: string;
  comment: string;
  visibility: FeedbackVisibility;
  publishedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const studentFeedbackSchema = new Schema<IStudentFeedback>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    classBatchId: { type: Schema.Types.ObjectId, ref: 'ClassBatch', default: null },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', default: null },
    teacherId: { type: Schema.Types.ObjectId, ref: 'TeacherProfile', default: null },
    authorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    authorRole: { type: String, enum: ['OWNER', 'TEACHER'], required: true },
    periodLabel: { type: String, trim: true, maxlength: 60 },
    category: { type: String, enum: FEEDBACK_CATEGORIES, default: 'ACADEMIC', required: true },
    sentiment: { type: String, enum: FEEDBACK_SENTIMENTS, default: 'POSITIVE', required: true },
    ratings: {
      discipline: { type: Number, min: 1, max: 5 },
      participation: { type: Number, min: 1, max: 5 },
      homework: { type: Number, min: 1, max: 5 }
    },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    comment: { type: String, required: true, trim: true, maxlength: 1000 },
    visibility: {
      type: String,
      enum: FEEDBACK_VISIBILITIES,
      default: 'PARENT_AND_STUDENT',
      required: true
    },
    publishedAt: { type: Date, default: () => new Date(), required: true }
  },
  { timestamps: true }
);

studentFeedbackSchema.index({ instituteId: 1, studentId: 1, publishedAt: -1 });

export const StudentFeedbackModel = mongoose.model<IStudentFeedback>(
  'StudentFeedback',
  studentFeedbackSchema
);
