import mongoose, { Schema, type Types } from 'mongoose';
import { ACCOUNT_STATUSES, type AccountStatus } from './enums.js';

/**
 * Architecture-ready link between future Parent User accounts and permitted Students.
 * // TODO — product decision required: Parent account linking & credential delivery (Context.md §14)
 */
export interface IGuardianLink {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId;
  parentUserId: Types.ObjectId;
  studentId: Types.ObjectId;
  relationship: string;
  verifiedAt?: Date;
  status: AccountStatus;
  createdAt: Date;
  updatedAt: Date;
}

const guardianLinkSchema = new Schema<IGuardianLink>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    parentUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    relationship: { type: String, required: true, trim: true, maxlength: 40 },
    verifiedAt: { type: Date },
    status: { type: String, enum: ACCOUNT_STATUSES, default: 'ACTIVE', required: true }
  },
  { timestamps: true }
);

guardianLinkSchema.index({ instituteId: 1, parentUserId: 1, studentId: 1 }, { unique: true });

export const GuardianLinkModel = mongoose.model<IGuardianLink>('GuardianLink', guardianLinkSchema);
