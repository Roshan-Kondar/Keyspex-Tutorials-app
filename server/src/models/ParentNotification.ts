import mongoose, { Schema, type Types } from 'mongoose';

export const PARENT_NOTIFICATION_TYPES = [
  'FEE_DUE',
  'FEE_OVERDUE',
  'ATTENDANCE_ABSENT',
  'MARKS_PUBLISHED',
  'FEEDBACK_ADDED',
  'TIMETABLE_UPDATED'
] as const;
export type ParentNotificationType = (typeof PARENT_NOTIFICATION_TYPES)[number];

export interface IParentNotification {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId;
  branchId: Types.ObjectId;
  parentUserId: Types.ObjectId;
  studentId: Types.ObjectId;
  type: ParentNotificationType;
  title: string;
  body: string;
  referenceType?: 'STUDENT_FEE' | 'ATTENDANCE' | 'ASSESSMENT' | 'FEEDBACK' | 'TIMETABLE';
  referenceId?: string;
  upiLink?: string;
  readAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const parentNotificationSchema = new Schema<IParentNotification>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    parentUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    type: { type: String, enum: PARENT_NOTIFICATION_TYPES, required: true },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    body: { type: String, required: true, trim: true, maxlength: 500 },
    referenceType: {
      type: String,
      enum: ['STUDENT_FEE', 'ATTENDANCE', 'ASSESSMENT', 'FEEDBACK', 'TIMETABLE']
    },
    referenceId: { type: String, trim: true, maxlength: 64 },
    upiLink: { type: String, trim: true, maxlength: 500 },
    readAt: { type: Date }
  },
  { timestamps: true }
);

parentNotificationSchema.index({
  instituteId: 1,
  parentUserId: 1,
  readAt: 1,
  createdAt: -1
});

export const ParentNotificationModel = mongoose.model<IParentNotification>(
  'ParentNotification',
  parentNotificationSchema
);
