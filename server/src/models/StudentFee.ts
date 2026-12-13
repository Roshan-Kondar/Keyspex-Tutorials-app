import mongoose, { Schema, type Types } from 'mongoose';
import { FEE_MODES, FEE_SOURCE_TYPES, type FeeMode, type FeeSourceType } from './enums.js';

export interface IStudentFee {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId;
  branchId: Types.ObjectId;
  studentId: Types.ObjectId;
  feePlanId?: Types.ObjectId | null;
  sourceType: FeeSourceType;
  title: string;
  currency: string;
  totalAmountPaise: number;
  paidAmountPaise: number;
  paymentMode: FeeMode;
  dueDate?: Date;
  status: 'PENDING' | 'PARTIAL' | 'PAID' | 'CANCELLED';
  createdByUserId: Types.ObjectId;
  notes?: string;
  createdAt: Date;
  updatedAt: Date;
}

const studentFeeSchema = new Schema<IStudentFee>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    feePlanId: { type: Schema.Types.ObjectId, ref: 'FeePlan', default: null },
    sourceType: { type: String, enum: FEE_SOURCE_TYPES, required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    currency: { type: String, default: 'INR', uppercase: true, minlength: 3, maxlength: 3 },
    totalAmountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isSafeInteger,
        message: 'totalAmountPaise must be a safe integer'
      }
    },
    paidAmountPaise: {
      type: Number,
      default: 0,
      required: true,
      min: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: 'paidAmountPaise must be a safe integer'
      }
    },
    paymentMode: { type: String, enum: FEE_MODES, required: true },
    dueDate: { type: Date },
    status: {
      type: String,
      enum: ['PENDING', 'PARTIAL', 'PAID', 'CANCELLED'],
      default: 'PENDING',
      required: true
    },
    createdByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    notes: { type: String, trim: true, maxlength: 600 }
  },
  { timestamps: true }
);

studentFeeSchema.index({ instituteId: 1, branchId: 1, status: 1 });
studentFeeSchema.index({ instituteId: 1, studentId: 1 });

export const StudentFeeModel = mongoose.model<IStudentFee>('StudentFee', studentFeeSchema);
