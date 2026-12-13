import mongoose, { Schema, type Types } from 'mongoose';
import { ROLES, type Role } from './enums.js';

export interface IAuditLog {
  _id: Types.ObjectId;
  instituteId: Types.ObjectId | null;
  branchId?: Types.ObjectId | null;
  actorUserId: Types.ObjectId;
  actorRole: Role;
  action: string;
  targetType: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
  createdAt: Date;
}

const auditLogSchema = new Schema<IAuditLog>(
  {
    instituteId: { type: Schema.Types.ObjectId, ref: 'Institute', default: null, index: true },
    branchId: { type: Schema.Types.ObjectId, ref: 'Branch', default: null, index: true },
    actorUserId: { type: Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    actorRole: { type: String, enum: ROLES, required: true },
    action: { type: String, required: true, trim: true, maxlength: 80, index: true },
    targetType: { type: String, required: true, trim: true, maxlength: 60 },
    targetId: { type: String, trim: true, maxlength: 100 },
    metadata: { type: Schema.Types.Mixed }
  },
  {
    timestamps: { createdAt: true, updatedAt: false }
  }
);

auditLogSchema.index({ instituteId: 1, createdAt: -1 });

export const AuditLogModel = mongoose.model<IAuditLog>('AuditLog', auditLogSchema);
