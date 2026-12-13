import mongoose, { Schema, type Types } from 'mongoose';
import { BRANCH_STATUSES, type BranchStatus } from './enums.js';

export interface IBranch {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId;
  name: string;
  code: string;
  address: string;
  city?: string;
  phone?: string;
  email?: string;
  status: BranchStatus;
  archivedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const branchSchema = new Schema<IBranch>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 140 },
    code: { type: String, required: true, trim: true, uppercase: true, maxlength: 24 },
    address: { type: String, required: true, trim: true, maxlength: 300 },
    city: { type: String, trim: true, maxlength: 80 },
    phone: { type: String, trim: true, maxlength: 20 },
    email: { type: String, trim: true, lowercase: true, maxlength: 254 },
    status: { type: String, enum: BRANCH_STATUSES, default: 'ACTIVE', required: true },
    archivedAt: { type: Date }
  },
  { timestamps: true }
);

branchSchema.index({ instituteId: 1, code: 1 }, { unique: true });
branchSchema.index({ instituteId: 1, status: 1 });

export const BranchModel = mongoose.model<IBranch>('Branch', branchSchema);
