import mongoose, { Schema, type Types } from 'mongoose';
import { DAYS_OF_WEEK, type DayOfWeek } from './enums.js';

export interface ITimetableEntry {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId;
  branchId: Types.ObjectId;
  classBatchId: Types.ObjectId;
  subjectId: Types.ObjectId;
  teacherId: Types.ObjectId;
  dayOfWeek: DayOfWeek;
  specificDate?: Date;
  startMinute: number;
  endMinute: number;
  startTime: string;
  endTime: string;
  room?: string;
  periodLabel: string;
  effectiveFrom: Date;
  effectiveTo?: Date;
  revisionOfId?: Types.ObjectId | null;
  status: 'ACTIVE' | 'REVISED' | 'ARCHIVED';
  createdAt: Date;
  updatedAt: Date;
}

const timetableEntrySchema = new Schema<ITimetableEntry>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    classBatchId: { type: Schema.Types.ObjectId, ref: 'ClassBatch', required: true, index: true },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true },
    teacherId: { type: Schema.Types.ObjectId, ref: 'TeacherProfile', required: true, index: true },
    dayOfWeek: { type: String, enum: DAYS_OF_WEEK, required: true },
    specificDate: { type: Date },
    startMinute: { type: Number, required: true, min: 0, max: 1439 },
    endMinute: { type: Number, required: true, min: 1, max: 1440 },
    startTime: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
    endTime: { type: String, required: true, match: /^\d{2}:\d{2}$/ },
    room: { type: String, trim: true, uppercase: true, maxlength: 40 },
    periodLabel: { type: String, required: true, trim: true, maxlength: 80 },
    effectiveFrom: { type: Date, required: true },
    effectiveTo: { type: Date },
    revisionOfId: { type: Schema.Types.ObjectId, ref: 'TimetableEntry', default: null },
    status: {
      type: String,
      enum: ['ACTIVE', 'REVISED', 'ARCHIVED'],
      default: 'ACTIVE',
      required: true
    }
  },
  { timestamps: true }
);

timetableEntrySchema.index({ instituteId: 1, branchId: 1, dayOfWeek: 1, status: 1 });
timetableEntrySchema.index({ instituteId: 1, teacherId: 1, dayOfWeek: 1, status: 1 });

export const TimetableEntryModel = mongoose.model<ITimetableEntry>(
  'TimetableEntry',
  timetableEntrySchema
);
