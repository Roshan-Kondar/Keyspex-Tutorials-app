import type mongoose from 'mongoose';
import { AuditLogModel } from '../../models/AuditLog.js';
import type { Role } from '../../models/enums.js';

export interface AuditLogInput {
  instituteId: string | null;
  branchId?: string | null;
  actorUserId: string;
  actorRole: Role;
  action: string;
  targetType: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
  session?: mongoose.ClientSession | null;
}

export async function recordAuditLog(input: AuditLogInput): Promise<void> {
  await AuditLogModel.create(
    [
      {
        instituteId: input.instituteId,
        branchId: input.branchId ?? null,
        actorUserId: input.actorUserId,
        actorRole: input.actorRole,
        action: input.action,
        targetType: input.targetType,
        targetId: input.targetId,
        metadata: input.metadata
      }
    ],
    input.session ? { session: input.session } : undefined
  );
}
