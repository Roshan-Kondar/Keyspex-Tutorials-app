import mongoose, { Schema, type Types } from 'mongoose';
import { ENROLLMENT_STATUSES, type EnrollmentStatus } from './enums.js';

export interface IStudent {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId;
  branchId: Types.ObjectId;
  classBatchId?: Types.ObjectId | null;
  userId?: Types.ObjectId;
  studentCode: string;
  fullName: string;
  phone: string;
  email?: string;
  guardianName: string;
  guardianPhone: string;
  guardianRelation?: string;
  enrollmentStatus: EnrollmentStatus;
  admissionDate: Date;
  notes?: string;
  importJobId?: Types.ObjectId | null;
  notificationOptOut?: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const studentSchema = new Schema<IStudent>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    classBatchId: {
      type: Schema.Types.ObjectId,
      ref: 'ClassBatch',
      default: null,
      index: true
    },
    userId: { type: Schema.Types.ObjectId, ref: 'User' },
    studentCode: {
      type: String,
      required: true,
      trim: true,
      uppercase: true,
      maxlength: 40
    },
    fullName: { type: String, required: true, trim: true, maxlength: 140 },
    phone: { type: String, required: true, trim: true, maxlength: 20 },
    email: { type: String, trim: true, lowercase: true, maxlength: 254 },
    guardianName: { type: String, required: true, trim: true, maxlength: 140 },
    guardianPhone: { type: String, required: true, trim: true, maxlength: 20 },
    guardianRelation: { type: String, trim: true, maxlength: 40 },
    enrollmentStatus: {
      type: String,
      enum: ENROLLMENT_STATUSES,
      default: 'ACTIVE',
      required: true
    },
    admissionDate: { type: Date, default: () => new Date(), required: true },
    notes: { type: String, trim: true, maxlength: 1000 },
    importJobId: { type: Schema.Types.ObjectId, ref: 'ImportJob', default: null },
    notificationOptOut: { type: Boolean, default: false }
  },
  { timestamps: true }
);

// Student code uniqueness is scoped strictly to the institute, never globally.
studentSchema.index({ instituteId: 1, studentCode: 1 }, { unique: true });
studentSchema.index({ instituteId: 1, branchId: 1, enrollmentStatus: 1 });
studentSchema.index({ instituteId: 1, phone: 1 });
studentSchema.index(
  { userId: 1 },
  { unique: true, partialFilterExpression: { userId: { $type: 'objectId' } } }
);

export const StudentModel = mongoose.model<IStudent>('Student', studentSchema);
