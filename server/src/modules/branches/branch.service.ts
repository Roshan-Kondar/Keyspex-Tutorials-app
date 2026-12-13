import { assertInstituteBranch } from '../../middleware/authorize.js';
import { AppError } from '../../middleware/errorHandler.js';
import { BranchModel, type IBranch } from '../../models/Branch.js';
import { ClassBatchModel } from '../../models/ClassBatch.js';
import type { BranchStatus } from '../../models/enums.js';
import { StudentModel } from '../../models/Student.js';
import { StudentFeeModel } from '../../models/StudentFee.js';
import { TeacherProfileModel } from '../../models/TeacherProfile.js';
import { recordAuditLog } from '../audit/audit.service.js';

export interface CreateBranchInput {
  instituteId: string;
  actorUserId: string;
  name: string;
  code: string;
  address: string;
  city?: string;
  phone?: string;
  email?: string;
}

export interface UpdateBranchInput {
  instituteId: string;
  actorUserId: string;
  branchId: string;
  name?: string;
  code?: string;
  address?: string;
  city?: string;
  phone?: string;
  email?: string;
  status?: BranchStatus;
}

function formatBranch(branch: IBranch) {
  return {
    id: branch._id.toString(),
    instituteId: branch.instituteId.toString(),
    name: branch.name,
    code: branch.code,
    address: branch.address,
    city: branch.city,
    phone: branch.phone,
    email: branch.email,
    status: branch.status,
    archivedAt: branch.archivedAt,
    createdAt: branch.createdAt,
    updatedAt: branch.updatedAt
  };
}

export async function listBranches(params: {
  instituteId: string;
  status?: BranchStatus | 'ALL';
  search?: string;
}) {
  const query: Record<string, unknown> = { instituteId: params.instituteId };
  if (params.status && params.status !== 'ALL') {
    query.status = params.status;
  }
  if (params.search?.trim()) {
    const escaped = params.search.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    query.$or = [{ name: regex }, { code: regex }, { city: regex }];
  }

  const branches = await BranchModel.find(query).sort({ status: 1, name: 1 }).lean();
  return branches.map(formatBranch);
}

export async function createBranch(input: CreateBranchInput) {
  const normalizedCode = input.code.trim().toUpperCase();
  const exists = await BranchModel.exists({
    instituteId: input.instituteId,
    code: normalizedCode
  });

  if (exists) {
    throw new AppError(409, 'BRANCH_CODE_EXISTS', `Branch code ${normalizedCode} already exists`);
  }

  const branch = await BranchModel.create({
    instituteId: input.instituteId,
    name: input.name.trim(),
    code: normalizedCode,
    address: input.address.trim(),
    city: input.city?.trim(),
    phone: input.phone?.trim(),
    email: input.email?.trim().toLowerCase(),
    status: 'ACTIVE'
  });

  await recordAuditLog({
    instituteId: input.instituteId,
    branchId: branch._id.toString(),
    actorUserId: input.actorUserId,
    actorRole: 'OWNER',
    action: 'BRANCH_CREATED',
    targetType: 'Branch',
    targetId: branch._id.toString(),
    metadata: { code: branch.code, name: branch.name }
  });

  return formatBranch(branch.toObject());
}

export async function getBranchDetail(instituteId: string, branchId: string) {
  const branch = await assertInstituteBranch(instituteId, branchId);
  const [activeStudents, teachers, classes, feeAgg] = await Promise.all([
    StudentModel.countDocuments({
      instituteId,
      branchId: branch._id,
      enrollmentStatus: 'ACTIVE'
    }),
    TeacherProfileModel.countDocuments({
      instituteId,
      branchIds: branch._id,
      status: 'ACTIVE'
    }),
    ClassBatchModel.countDocuments({
      instituteId,
      branchId: branch._id,
      status: 'ACTIVE'
    }),
    StudentFeeModel.aggregate<{ expectedPaise: number; paidPaise: number }>([
      {
        $match: {
          instituteId: branch.instituteId,
          branchId: branch._id,
          status: { $ne: 'CANCELLED' }
        }
      },
      {
        $group: {
          _id: null,
          expectedPaise: { $sum: '$totalAmountPaise' },
          paidPaise: { $sum: '$paidAmountPaise' }
        }
      }
    ])
  ]);

  const expectedPaise = feeAgg[0]?.expectedPaise ?? 0;
  const paidPaise = feeAgg[0]?.paidPaise ?? 0;

  return {
    ...formatBranch(branch),
    stats: {
      activeStudents,
      teachers,
      classes,
      outstandingPaise: Math.max(0, expectedPaise - paidPaise)
    }
  };
}

export async function updateBranch(input: UpdateBranchInput) {
  await assertInstituteBranch(input.instituteId, input.branchId);
  const branch = await BranchModel.findOne({ _id: input.branchId, instituteId: input.instituteId });
  if (!branch) {
    throw new AppError(404, 'BRANCH_NOT_FOUND', 'Branch not found in your institute');
  }

  if (input.code !== undefined) {
    const normalizedCode = input.code.trim().toUpperCase();
    if (normalizedCode !== branch.code) {
      const duplicate = await BranchModel.exists({
        instituteId: input.instituteId,
        code: normalizedCode,
        _id: { $ne: branch._id }
      });
      if (duplicate) {
        throw new AppError(
          409,
          'BRANCH_CODE_EXISTS',
          `Branch code ${normalizedCode} already exists`
        );
      }
      branch.code = normalizedCode;
    }
  }

  if (input.name !== undefined) branch.name = input.name.trim();
  if (input.address !== undefined) branch.address = input.address.trim();
  if (input.city !== undefined) branch.city = input.city.trim();
  if (input.phone !== undefined) branch.phone = input.phone.trim();
  if (input.email !== undefined) branch.email = input.email.trim().toLowerCase();

  let action = 'BRANCH_UPDATED';
  if (input.status !== undefined && input.status !== branch.status) {
    branch.status = input.status;
    if (input.status === 'ARCHIVED') {
      branch.archivedAt = new Date();
      action = 'BRANCH_ARCHIVED';
    } else {
      branch.archivedAt = undefined;
      action = 'BRANCH_REACTIVATED';
    }
  }

  await branch.save();

  await recordAuditLog({
    instituteId: input.instituteId,
    branchId: branch._id.toString(),
    actorUserId: input.actorUserId,
    actorRole: 'OWNER',
    action,
    targetType: 'Branch',
    targetId: branch._id.toString(),
    metadata: { status: branch.status }
  });

  return formatBranch(branch.toObject());
}
