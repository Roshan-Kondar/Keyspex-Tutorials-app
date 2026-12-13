import type { NextFunction, Request, Response } from 'express';
import mongoose from 'mongoose';
import { BranchModel, type IBranch } from '../models/Branch.js';
import type { Role } from '../models/enums.js';
import type { AuthContext } from '../types/express.js';
import { AppError } from './errorHandler.js';

export interface OwnerAuthContext extends AuthContext {
  role: 'OWNER';
  instituteId: string;
}

export function requireRoles(...allowedRoles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.auth) {
      throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
    }
    if (!allowedRoles.includes(req.auth.role)) {
      throw new AppError(403, 'FORBIDDEN', 'You do not have permission to perform this action');
    }
    next();
  };
}

export function getOwnerAuth(req: Request): OwnerAuthContext {
  if (!req.auth) {
    throw new AppError(401, 'UNAUTHORIZED', 'Authentication required');
  }
  if (req.auth.role !== 'OWNER' || !req.auth.instituteId) {
    throw new AppError(403, 'FORBIDDEN', 'Owner access with an active institute is required');
  }
  return req.auth as OwnerAuthContext;
}

export function requireOwnerContext(req: Request, _res: Response, next: NextFunction): void {
  getOwnerAuth(req);
  next();
}

export function assertValidObjectId(id: string, fieldName = 'id'): mongoose.Types.ObjectId {
  if (!mongoose.isValidObjectId(id)) {
    throw new AppError(400, 'INVALID_IDENTIFIER', `Invalid identifier for ${fieldName}`);
  }
  return new mongoose.Types.ObjectId(id);
}

/**
 * Verifies that branchId exists and belongs to the authenticated institute.
 * Never reveals whether a branch exists in another institute.
 */
export async function assertInstituteBranch(
  instituteId: string,
  branchId: string,
  options?: { requireActive?: boolean; session?: mongoose.ClientSession | null }
): Promise<IBranch> {
  assertValidObjectId(branchId, 'branchId');
  const branch = await BranchModel.findOne({ _id: branchId, instituteId })
    .session(options?.session ?? null)
    .lean();

  if (!branch) {
    throw new AppError(404, 'BRANCH_NOT_FOUND', 'Branch not found in your institute');
  }

  if (options?.requireActive && branch.status !== 'ACTIVE') {
    throw new AppError(
      409,
      'BRANCH_ARCHIVED',
      'Cannot create or assign active operations in an archived branch'
    );
  }

  return branch;
}
