import mongoose, { Schema, type Types } from 'mongoose';

export const ATTENDANCE_STATUSES = ['PRESENT', 'ABSENT', 'LATE', 'EXCUSED'] as const;
export type AttendanceStatus = (typeof ATTENDANCE_STATUSES)[number];

export interface IAttendanceRecord {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId;
  branchId: Types.ObjectId;
  classBatchId: Types.ObjectId;
  sessionId: Types.ObjectId;
  studentId: Types.ObjectId;
  dateKey: string;
  sessionDate: Date;
  status: AttendanceStatus;
  remarks?: string;
  markedByUserId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const attendanceRecordSchema = new Schema<IAttendanceRecord>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    classBatchId: {
      type: Schema.Types.ObjectId,
      ref: 'ClassBatch',
      required: true,
      index: true
    },
    sessionId: {
      type: Schema.Types.ObjectId,
      ref: 'AttendanceSession',
      required: true,
      index: true
    },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    dateKey: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    sessionDate: { type: Date, required: true },
    status: { type: String, enum: ATTENDANCE_STATUSES, required: true },
    remarks: { type: String, trim: true, maxlength: 300 },
    markedByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true }
  },
  { timestamps: true }
);

attendanceRecordSchema.index({ sessionId: 1, studentId: 1 }, { unique: true });
attendanceRecordSchema.index({ instituteId: 1, studentId: 1, dateKey: -1 });

export const AttendanceRecordModel = mongoose.model<IAttendanceRecord>(
  'AttendanceRecord',
  attendanceRecordSchema
);
