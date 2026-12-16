import mongoose, { Schema, type Types } from 'mongoose';
import { ACCOUNT_STATUSES, type AccountStatus } from './enums.js';

export interface IInstituteSettings {
  // TODO — product decision required: finalize student-code generation rules (Context.md §14)
  studentCodePrefix: string;
  studentCodeNextSeq: number;
  parentCodeNextSeq: number;
  teacherCodeNextSeq: number;
  // TODO — product decision required: finalize duplicate resolution policy during import (Context.md §14)
  duplicateMatchStrategy: 'CODE_OR_PHONE_NAME' | 'CODE_ONLY';
  upiMerchantVpa?: string;
  upiMerchantName: string;
  // TODO — product decision required: reminder timing, frequency & consent rules (Context.md §14)
  reminderPolicy: {
    enabled: boolean;
    daysBeforeDue: number;
    repeatIntervalDays: number;
  };
}

export interface IInstitute {
  _id: Types.ObjectId;
  name: string;
  ownerUserId: Types.ObjectId;
  contactEmail?: string;
  contactPhone?: string;
  address?: string;
  currency: string;
  status: AccountStatus;
  settings: IInstituteSettings;
  createdAt: Date;
  updatedAt: Date;
}

const instituteSchema = new Schema<IInstitute>(
  {
    name: { type: String, required: true, trim: true, maxlength: 160 },
    ownerUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    contactEmail: { type: String, trim: true, lowercase: true, maxlength: 254 },
    contactPhone: { type: String, trim: true, maxlength: 20 },
    address: { type: String, trim: true, maxlength: 400 },
    currency: { type: String, default: 'INR', uppercase: true, minlength: 3, maxlength: 3 },
    status: { type: String, enum: ACCOUNT_STATUSES, default: 'ACTIVE', required: true },
    settings: {
      studentCodePrefix: { type: String, default: 'KSPX', trim: true, uppercase: true, maxlength: 12 },
      studentCodeNextSeq: { type: Number, default: 1, min: 1 },
      parentCodeNextSeq: { type: Number, default: 1, min: 1 },
      teacherCodeNextSeq: { type: Number, default: 1, min: 1 },
      duplicateMatchStrategy: {
        type: String,
        enum: ['CODE_OR_PHONE_NAME', 'CODE_ONLY'],
        default: 'CODE_OR_PHONE_NAME'
      },
      upiMerchantVpa: { type: String, trim: true, maxlength: 120 },
      upiMerchantName: { type: String, default: 'Keyspex Tutorials', trim: true, maxlength: 120 },
      reminderPolicy: {
        enabled: { type: Boolean, default: false },
        daysBeforeDue: { type: Number, default: 3, min: 0, max: 30 },
        repeatIntervalDays: { type: Number, default: 7, min: 1, max: 60 }
      }
    }
  },
  { timestamps: true }
);

export const InstituteModel = mongoose.model<IInstitute>('Institute', instituteSchema);
