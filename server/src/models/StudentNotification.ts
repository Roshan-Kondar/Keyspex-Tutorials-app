import mongoose, { Schema, type Types } from 'mongoose';

export const STUDENT_NOTIFICATION_TYPES = [
  'FEE_DUE',
  'FEE_OVERDUE',
  'MARKS_PUBLISHED',
  'NOTE_ADDED',
  'TIMETABLE_UPDATED'
] as const;
export type StudentNotificationType = (typeof STUDENT_NOTIFICATION_TYPES)[number];

export interface IStudentNotification {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId;
  branchId: Types.ObjectId;
  studentId: Types.ObjectId;
  type: StudentNotificationType;
  title: string;
  body: string;
  referenceType?: 'STUDENT_FEE' | 'ASSESSMENT' | 'STUDY_MATERIAL' | 'TIMETABLE';
  referenceId?: string;
  upiLink?: string;
  readAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const studentNotificationSchema = new Schema<IStudentNotification>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    type: { type: String, enum: STUDENT_NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    body: { type: String, required: true, trim: true, maxlength: 500 },
    referenceType: {
      type: String,
      enum: ['STUDENT_FEE', 'ASSESSMENT', 'STUDY_MATERIAL', 'TIMETABLE']
    },
    referenceId: { type: String, trim: true, maxlength: 64 },
    upiLink: { type: String, trim: true, maxlength: 500 },
    readAt: { type: Date }
  },
  { timestamps: true }
);

studentNotificationSchema.index({ instituteId: 1, studentId: 1, readAt: 1, createdAt: -1 });

export const StudentNotificationModel = mongoose.model<IStudentNotification>(
  'StudentNotification',
  studentNotificationSchema
);