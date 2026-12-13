import mongoose, { Schema, type Types } from 'mongoose';
import { ACCOUNT_STATUSES, FEE_MODES, type AccountStatus, type FeeMode } from './enums.js';

export interface IFeePlan {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId;
  branchId?: Types.ObjectId | null;
  classBatchId?: Types.ObjectId | null;
  name: string;
  description?: string;
  amountPaise: number;
  currency: string;
  defaultMode: FeeMode;
  status: AccountStatus;
  createdAt: Date;
  updatedAt: Date;
}

const feePlanSchema = new Schema<IFeePlan>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },
    classBatchId: { type: Schema.Types.ObjectId, ref: 'ClassBatch', default: null, index: true },
    name: { type: String, required: true, trim: true, maxlength: 140 },
    description: { type: String, trim: true, maxlength: 400 },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isSafeInteger,
        message: 'amountPaise must be an integer in minor units'
      }
    },
    currency: { type: String, default: 'INR', uppercase: true, minlength: 3, maxlength: 3 },
    defaultMode: { type: String, enum: FEE_MODES, default: 'FULL', required: true },
    status: { type: String, enum: ACCOUNT_STATUSES, default: 'ACTIVE', required: true }
  },
  { timestamps: true }
);

feePlanSchema.index({ instituteId: 1, status: 1 });

export const FeePlanModel = mongoose.model<IFeePlan>('FeePlan', feePlanSchema);
