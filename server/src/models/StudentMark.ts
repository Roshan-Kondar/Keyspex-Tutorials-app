import mongoose, { Schema, type Types } from 'mongoose';

export interface IStudentMark {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId;
  branchId: Types.ObjectId;
  assessmentId: Types.ObjectId;
  studentId: Types.ObjectId;
  obtainedMarks: number | null;
  isAbsent: boolean;
  remarks?: string;
  gradedByUserId?: Types.ObjectId | null;
  createdAt: Date;
  updatedAt: Date;
}

const studentMarkSchema = new Schema<IStudentMark>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    assessmentId: {
      type: Schema.Types.ObjectId,
      ref: 'Assessment',
      required: true,
      index: true
    },
    studentId: { type: Schema.Types.ObjectId, ref: 'Student', required: true, index: true },
    obtainedMarks: { type: Number, default: null, min: 0 },
    isAbsent: { type: Boolean, default: false, required: true },
    remarks: { type: String, trim: true, maxlength: 300 },
    gradedByUserId: { type: Schema.Types.ObjectId, ref: 'User', default: null }
  },
  { timestamps: true }
);

studentMarkSchema.index({ assessmentId: 1, studentId: 1 }, { unique: true });
studentMarkSchema.index({ instituteId: 1, studentId: 1, createdAt: -1 });

export const StudentMarkModel = mongoose.model<IStudentMark>('StudentMark', studentMarkSchema);