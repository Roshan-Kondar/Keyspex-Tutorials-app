import mongoose, { Schema, type Types } from 'mongoose';

export const ATTENDANCE_SESSION_STATUSES = ['SUBMITTED', 'LOCKED'] as const;
export type AttendanceSessionStatus = (typeof ATTENDANCE_SESSION_STATUSES)[number];

export interface IAttendanceSession {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId;
  branchId: Types.ObjectId;
  classBatchId: Types.ObjectId;
  dateKey: string;
  sessionDate: Date;
  markedByUserId: Types.ObjectId;
  teacherId?: Types.ObjectId | null;
  notes?: string;
  status: AttendanceSessionStatus;
  createdAt: Date;
  updatedAt: Date;
}

const attendanceSessionSchema = new Schema<IAttendanceSession>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    classBatchId: {
      type: Schema.Types.ObjectId,
      ref: 'ClassBatch',
      required: true,
      index: true
    },
    dateKey: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    sessionDate: { type: Date, required: true },
    markedByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    teacherId: { type: Schema.Types.ObjectId, ref: 'TeacherProfile', default: null },
    notes: { type: String, trim: true, maxlength: 400 },
    status: {
      type: String,
      enum: ATTENDANCE_SESSION_STATUSES,
      default: 'SUBMITTED',
      required: true
    }
  },
  { timestamps: true }
);

attendanceSessionSchema.index({ instituteId: 1, classBatchId: 1, dateKey: 1 }, { unique: true });

export const AttendanceSessionModel = mongoose.model<IAttendanceSession>(
  'AttendanceSession',
  attendanceSessionSchema
);
