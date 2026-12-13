import mongoose, { Schema, type Types } from 'mongoose';
import { ACCOUNT_STATUSES, type AccountStatus } from './enums.js';

export interface ITeacherProfile {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId;
  userId: Types.ObjectId;
  branchIds: Types.ObjectId[];
  qualification?: string;
  status: AccountStatus;
  createdAt: Date;
  updatedAt: Date;
}

const teacherProfileSchema = new Schema<ITeacherProfile>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    branchIds: [{ type: Schema.Types.ObjectId, ref: 'Branch', required: true }],
    qualification: { type: String, trim: true, maxlength: 160 },
    status: { type: String, enum: ACCOUNT_STATUSES, default: 'ACTIVE', required: true }
  },
  { timestamps: true }
);

teacherProfileSchema.index({ instituteId: 1, userId: 1 }, { unique: true });
teacherProfileSchema.index({ instituteId: 1, branchIds: 1, status: 1 });

export const TeacherProfileModel = mongoose.model<ITeacherProfile>(
  'TeacherProfile',
  teacherProfileSchema
);
