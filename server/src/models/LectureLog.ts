import mongoose, { Schema, type Types } from 'mongoose';

export const LECTURE_STATUSES = ['CONDUCTED', 'CANCELLED'] as const;
export type LectureStatus = (typeof LECTURE_STATUSES)[number];

export interface ILectureLog {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId;
  branchId: Types.ObjectId;
  teacherId: Types.ObjectId;
  classBatchId: Types.ObjectId;
  subjectId: Types.ObjectId;
  timetableEntryId?: Types.ObjectId | null;
  dateKey: string;
  conductedAt: Date;
  startTime?: string;
  endTime?: string;
  durationMinutes: number;
  topicCovered: string;
  notes?: string;
  status: LectureStatus;
  createdByUserId: Types.ObjectId;
  createdAt: Date;
  updatedAt: Date;
}

const lectureLogSchema = new Schema<ILectureLog>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    teacherId: {
      type: Schema.Types.ObjectId,
      ref: 'TeacherProfile',
      required: true,
      index: true
    },
    classBatchId: {
      type: Schema.Types.ObjectId,
      ref: 'ClassBatch',
      required: true,
      index: true
    },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true, index: true },
    timetableEntryId: {
      type: Schema.Types.ObjectId,
      ref: 'TimetableEntry',
      default: null
    },
    dateKey: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    conductedAt: { type: Date, required: true, default: () => new Date() },
    startTime: { type: String, match: /^\d{2}:\d{2}$/ },
    endTime: { type: String, match: /^\d{2}:\d{2}$/ },
    durationMinutes: { type: Number, required: true, min: 5, max: 480, default: 60 },
    topicCovered: { type: String, required: true, trim: true, maxlength: 200 },
    notes: { type: String, trim: true, maxlength: 1000 },
    status: {
      type: String,
      enum: LECTURE_STATUSES,
      default: 'CONDUCTED',
      required: true
    },
    createdByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true }
  },
  { timestamps: true }
);

lectureLogSchema.index({ instituteId: 1, teacherId: 1, status: 1, dateKey: -1 });
lectureLogSchema.index({
  instituteId: 1,
  teacherId: 1,
  classBatchId: 1,
  subjectId: 1,
  dateKey: -1
});
lectureLogSchema.index(
  { timetableEntryId: 1, dateKey: 1 },
  {
    unique: true,
    partialFilterExpression: {
      timetableEntryId: { $type: 'objectId' },
      status: 'CONDUCTED'
    }
  }
);

export const LectureLogModel = mongoose.model<ILectureLog>('LectureLog', lectureLogSchema);
