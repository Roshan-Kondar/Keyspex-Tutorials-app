import mongoose, { Schema, type Types } from 'mongoose';

export interface IInstallment {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId;
  branchId: Types.ObjectId;
  studentId: Types.ObjectId;
  studentFeeId: Types.ObjectId;
  sequenceNumber: number;
  label: string;
  dueDate: Date;
  amountPaise: number;
  paidPaise: number;
  status: 'PENDING' | 'PARTIAL' | 'PAID';
  createdAt: Date;
  updatedAt: Date;
}

const installmentSchema = new Schema<IInstallment>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    studentFeeId: {
      type: Schema.Types.ObjectId,
      ref: 'StudentFee',
      required: true,
      index: true
    },
    sequenceNumber: { type: Number, required: true, min: 1 },
    label: { type: String, required: true, trim: true, maxlength: 100 },
    dueDate: { type: Date, required: true, index: true },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isSafeInteger,
        message: 'amountPaise must be a safe integer'
      }
    },
    paidPaise: {
      type: Number,
      default: 0,
      required: true,
      min: 0,
      validate: {
        validator: Number.isSafeInteger,
        message: 'paidPaise must be a safe integer'
      }
    },
    status: {
      type: String,
      enum: ['PENDING', 'PARTIAL', 'PAID'],
      default: 'PENDING',
      required: true
    }
  },
  { timestamps: true }
);

installmentSchema.index({ studentFeeId: 1, sequenceNumber: 1 }, { unique: true });
installmentSchema.index({ instituteId: 1, branchId: 1, dueDate: 1, status: 1 });

export const InstallmentModel = mongoose.model<IInstallment>('Installment', installmentSchema);
