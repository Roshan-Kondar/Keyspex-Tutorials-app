import mongoose, { Schema, type Types } from 'mongoose';
import {
  PAYMENT_ENTRY_TYPES,
  PAYMENT_METHODS,
  type PaymentEntryType,
  type PaymentMethod
} from './enums.js';

export interface IPayment {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId;
  branchId: Types.ObjectId;
  studentId: Types.ObjectId;
  studentFeeId: Types.ObjectId;
  installmentId?: Types.ObjectId | null;
  allocations?: Array<{ installmentId: Types.ObjectId; amountPaise: number }>;
  entryType: PaymentEntryType;
  amountPaise: number;
  currency: string;
  method: PaymentMethod;
  referenceNumber?: string;
  receiptNumber: string;
  paidAt: Date;
  recordedByUserId: Types.ObjectId;
  reversesPaymentId?: Types.ObjectId | null;
  notes?: string;
  createdAt: Date;
}

const paymentSchema = new Schema<IPayment>(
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
    installmentId: { type: Schema.Types.ObjectId, ref: 'Installment', default: null },
    allocations: {
      type: [
        {
          _id: false,
          installmentId: { type: Schema.Types.ObjectId, ref: 'Installment', required: true },
          amountPaise: { type: Number, required: true, min: 1 }
        }
      ],
      default: []
    },
    entryType: { type: String, enum: PAYMENT_ENTRY_TYPES, required: true },
    amountPaise: {
      type: Number,
      required: true,
      min: 1,
      validate: {
        validator: Number.isSafeInteger,
        message: 'amountPaise must be a safe positive integer'
      }
    },
    currency: { type: String, default: 'INR', uppercase: true, minlength: 3, maxlength: 3 },
    method: { type: String, enum: PAYMENT_METHODS, required: true },
    referenceNumber: { type: String, trim: true, maxlength: 120 },
    receiptNumber: { type: String, required: true, trim: true, maxlength: 60 },
    paidAt: { type: Date, default: () => new Date(), required: true, index: true },
    recordedByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    reversesPaymentId: { type: Schema.Types.ObjectId, ref: 'Payment', default: null },
    notes: { type: String, trim: true, maxlength: 500 }
  },
  {
    timestamps: { createdAt: true, updatedAt: false }
  }
);

paymentSchema.index({ instituteId: 1, receiptNumber: 1 }, { unique: true });
paymentSchema.index({ instituteId: 1, branchId: 1, paidAt: -1 });
paymentSchema.index(
  { reversesPaymentId: 1 },
  {
    unique: true,
    partialFilterExpression: { reversesPaymentId: { $type: 'objectId' } }
  }
);

export const PaymentModel = mongoose.model<IPayment>('Payment', paymentSchema);
