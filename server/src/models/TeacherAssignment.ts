import mongoose, { Schema, type Types } from 'mongoose';
import { ACCOUNT_STATUSES, type AccountStatus } from './enums.js';

export interface ITeacherAssignment {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId;
  teacherId: Types.ObjectId;
  branchId: Types.ObjectId;
  classBatchId: Types.ObjectId;
  subjectId: Types.ObjectId;
  status: AccountStatus;
  createdAt: Date;
  updatedAt: Date;
}

const teacherAssignmentSchema = new Schema<ITeacherAssignment>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    teacherId: { type: Schema.Types.ObjectId, ref: 'TeacherProfile', required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    classBatchId: { type: Schema.Types.ObjectId, ref: 'ClassBatch', required: true, index: true },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true, index: true },
    status: { type: String, enum: ACCOUNT_STATUSES, default: 'ACTIVE', required: true }
  },
  { timestamps: true }
);

teacherAssignmentSchema.index(
  { instituteId: 1, teacherId: 1, branchId: 1, classBatchId: 1, subjectId: 1 },
  { unique: true }
);

export const TeacherAssignmentModel = mongoose.model<ITeacherAssignment>(
  'TeacherAssignment',
  teacherAssignmentSchema
);
