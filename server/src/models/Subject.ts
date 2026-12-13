import mongoose, { Schema, type Types } from 'mongoose';
import { ACCOUNT_STATUSES, type AccountStatus } from './enums.js';

export interface ISubject {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId;
  name: string;
  code: string;
  description?: string;
  status: AccountStatus;
  createdAt: Date;
  updatedAt: Date;
}

const subjectSchema = new Schema<ISubject>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    code: { type: String, required: true, trim: true, uppercase: true, maxlength: 24 },
    description: { type: String, trim: true, maxlength: 300 },
    status: { type: String, enum: ACCOUNT_STATUSES, default: 'ACTIVE', required: true }
  },
  { timestamps: true }
);

subjectSchema.index({ instituteId: 1, code: 1 }, { unique: true });
subjectSchema.index({ instituteId: 1, status: 1 });

export const SubjectModel = mongoose.model<ISubject>('Subject', subjectSchema);
