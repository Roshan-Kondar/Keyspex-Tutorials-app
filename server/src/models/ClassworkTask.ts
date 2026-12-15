import mongoose, { Schema, type Types } from 'mongoose';

export const CLASSWORK_TASK_TYPES = ['CLASSWORK', 'HOMEWORK'] as const;
export type ClassworkTaskType = (typeof CLASSWORK_TASK_TYPES)[number];

export interface IClassworkTask {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId;
  branchId: Types.ObjectId;
  classBatchId: Types.ObjectId;
  subjectId: Types.ObjectId;
  teacherId?: Types.ObjectId | null;
  createdByUserId: Types.ObjectId;
  taskType: ClassworkTaskType;
  title: string;
  description?: string;
  assignedDateKey: string;
  assignedDate: Date;
  dueDateKey?: string;
  dueDate?: Date;
  status: 'ACTIVE' | 'ARCHIVED';
  createdAt: Date;
  updatedAt: Date;
}

const classworkTaskSchema = new Schema<IClassworkTask>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', required: true, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', required: true, index: true },
    classBatchId: {
      type: Schema.Types.ObjectId,
      ref: 'ClassBatch',
      required: true,
      index: true
    },
    subjectId: { type: Schema.Types.ObjectId, ref: 'Subject', required: true, index: true },
    teacherId: { type: Schema.Types.ObjectId, ref: 'TeacherProfile', default: null },
    createdByUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    taskType: { type: String, enum: CLASSWORK_TASK_TYPES, required: true },
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 2000 },
    assignedDateKey: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    assignedDate: { type: Date, required: true },
    dueDateKey: { type: String, match: /^\d{4}-\d{2}-\d{2}$/ },
    dueDate: { type: Date },
    status: { type: String, enum: ['ACTIVE', 'ARCHIVED'], default: 'ACTIVE', required: true }
  },
  { timestamps: true }
);

classworkTaskSchema.index({ instituteId: 1, classBatchId: 1, status: 1, assignedDateKey: -1 });
classworkTaskSchema.index({ instituteId: 1, classBatchId: 1, status: 1, dueDateKey: 1 });

export const ClassworkTaskModel = mongoose.model<IClassworkTask>(
  'ClassworkTask',
  classworkTaskSchema
);
