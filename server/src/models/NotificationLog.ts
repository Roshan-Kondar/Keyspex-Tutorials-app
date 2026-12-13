import mongoose, { Schema, type Types } from 'mongoose';

export interface INotificationLog {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId;
  branchId: Types.ObjectId;
  studentId: Types.ObjectId;
  studentFeeId?: Types.ObjectId | null;
  recipientType: 'STUDENT' | 'GUARDIAN';
  recipientName: string;
  recipientContact: string;
  channel: 'WHATSAPP' | 'SMS';
  provider: string;
  templateKey: string;
  templateVersion: string;
  upiLink?: string;
  status: 'QUEUED' | 'SENT' | 'SKIPPED_DRY_RUN' | 'FAILED' | 'OPTED_OUT';
  providerReference?: string;
  idempotencyKey: string;
  attempts: number;
  errorMessage?: string;
  sentAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

const notificationLogSchema = new Schema<INotificationLog>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    studentFeeId: { type: Schema.Types.ObjectId, ref: 'StudentFee', default: null },
    recipientType: { type: String, enum: ['STUDENT', 'GUARDIAN'], required: true },
    recipientName: { type: String, required: true, trim: true, maxlength: 140 },
    recipientContact: { type: String, required: true, trim: true, maxlength: 32 },
    channel: { type: String, enum: ['WHATSAPP', 'SMS'], required: true },
    provider: { type: String, required: true, trim: true, maxlength: 60 },
    templateKey: { type: String, required: true, trim: true, maxlength: 80 },
    templateVersion: { type: String, required: true, trim: true, maxlength: 24 },
    upiLink: { type: String, trim: true, maxlength: 500 },
    status: {
      type: String,
      enum: ['QUEUED', 'SENT', 'SKIPPED_DRY_RUN', 'FAILED', 'OPTED_OUT'],
      required: true
    },
    providerReference: { type: String, trim: true, maxlength: 120 },
    idempotencyKey: { type: String, required: true, trim: true, maxlength: 128 },
    attempts: { type: Number, default: 1, min: 1 },
    errorMessage: { type: String, trim: true, maxlength: 300 },
    sentAt: { type: Date }
  },
  { timestamps: true }
);

notificationLogSchema.index({ instituteId: 1, idempotencyKey: 1 }, { unique: true });
notificationLogSchema.index({ instituteId: 1, studentId: 1, createdAt: -1 });

export const NotificationLogModel = mongoose.model<INotificationLog>(
  'NotificationLog',
  notificationLogSchema
);
