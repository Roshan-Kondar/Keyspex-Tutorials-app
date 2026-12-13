import mongoose, { Schema, type Types } from 'mongoose';
import { ACCOUNT_STATUSES, type AccountStatus } from './enums.js';

export interface IClassBatch {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId;
  branchId: Types.ObjectId;
  name: string;
  code: string;
  // TODO — product decision required: academic year / course hierarchy rules (Context.md §14)
  academicYear?: string;
  // TODO — product decision required: strict batch capacity enforcement policy (Context.md §14)
  capacity?: number;
  status: AccountStatus;
  createdAt: Date;
  updatedAt: Date;
}

const classBatchSchema = new Schema<IClassBatch>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 140 },
    code: { type: String, required: true, trim: true, uppercase: true, maxlength: 32 },
    academicYear: { type: String, trim: true, maxlength: 24 },
    capacity: { type: Number, min: 1, max: 10000 },
    status: { type: String, enum: ACCOUNT_STATUSES, default: 'ACTIVE', required: true }
  },
  { timestamps: true }
);

classBatchSchema.index({ instituteId: 1, branchId: 1, code: 1 }, { unique: true });
classBatchSchema.index({ instituteId: 1, branchId: 1, status: 1 });

export const ClassBatchModel = mongoose.model<IClassBatch>('ClassBatch', classBatchSchema);
