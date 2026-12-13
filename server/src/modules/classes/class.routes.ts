import { Router } from 'express';
import mongoose from 'mongoose';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import {
  assertInstituteBranch,
  assertValidObjectId,
  getOwnerAuth,
  requireOwnerContext
} from '../../middleware/authorize.js';
import { AppError } from '../../middleware/errorHandler.js';
import {
  getValidatedBody,
  getValidatedParams,
  getValidatedQuery,
  validateRequest
} from '../../middleware/validate.js';
import { ClassBatchModel } from '../../models/ClassBatch.js';
import { ACCOUNT_STATUSES } from '../../models/enums.js';
import { StudentModel } from '../../models/Student.js';
import { recordAuditLog } from '../audit/audit.service.js';

const listQuerySchema = z.object({
  branchId: z.string().optional().default('ALL'),
  status: z.enum([...ACCOUNT_STATUSES, 'ALL']).optional().default('ALL'),
  search: z.string().trim().max(100).optional()
});

const classParamsSchema = z.object({
  classId: z.string().min(1)
});

const createClassSchema = z.object({
  branchId: z.string().min(1),
  name: z.string().trim().min(2).max(140),
  code: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .regex(/^[A-Za-z0-9_-]+$/, 'Class code must be alphanumeric (- or _)'),
  academicYear: z.string().trim().max(24).optional(),
  capacity: z.number().int().min(1).max(10000).optional()
});

const updateClassSchema = z.object({
  name: z.string().trim().min(2).max(140).optional(),
  code: z
    .string()
    .trim()
    .min(2)
    .max(32)
    .regex(/^[A-Za-z0-9_-]+$/, 'Class code must be alphanumeric (- or _)')
    .optional(),
  academicYear: z.string().trim().max(24).optional(),
  capacity: z.number().int().min(1).max(10000).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional()
});

export const classRouter = Router();

classRouter.use(authenticate, requireOwnerContext);

classRouter.get('/', validateRequest({ query: listQuerySchema }), async (req, res) => {
  const auth = getOwnerAuth(req);
  const query = getValidatedQuery<z.infer<typeof listQuerySchema>>(req);

  const filter: Record<string, unknown> = { instituteId: auth.instituteId };
  if (query.branchId && query.branchId !== 'ALL') {
    await assertInstituteBranch(auth.instituteId, query.branchId);
    filter.branchId = query.branchId;
  }
  if (query.status !== 'ALL') {
    filter.status = query.status;
  }
  if (query.search) {
    const regex = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: regex }, { code: regex }];
  }

  const classes = await ClassBatchModel.find(filter)
    .sort({ name: 1 })
    .populate<{ branchId: { _id: mongoose.Types.ObjectId; name: string } }>('branchId', 'name')
    .lean();

  const classIds = classes.map((c) => c._id);
  const studentCounts = await StudentModel.aggregate<{
    _id: mongoose.Types.ObjectId;
    count: number;
  }>([
    {
      $match: {
        instituteId: new mongoose.Types.ObjectId(auth.instituteId),
        classBatchId: { $in: classIds },
        enrollmentStatus: 'ACTIVE'
      }
    },
    { $group: { _id: '$classBatchId', count: { $sum: 1 } } }
  ]);
  const countMap = new Map(studentCounts.map((row) => [row._id.toString(), row.count]));

  res.status(200).json({
    success: true,
    data: classes.map((c) => ({
      id: c._id.toString(),
      instituteId: c.instituteId.toString(),
      branchId: c.branchId?._id ? c.branchId._id.toString() : String(c.branchId),
      branchName: c.branchId?.name,
      name: c.name,
      code: c.code,
      academicYear: c.academicYear,
      capacity: c.capacity,
      status: c.status,
      studentCount: countMap.get(c._id.toString()) ?? 0
    }))
  });
});

classRouter.post('/', validateRequest({ body: createClassSchema }), async (req, res) => {
  const auth = getOwnerAuth(req);
  const body = getValidatedBody<z.infer<typeof createClassSchema>>(req);

  const branch = await assertInstituteBranch(auth.instituteId, body.branchId, {
    requireActive: true
  });
  const code = body.code.toUpperCase();

  const duplicate = await ClassBatchModel.exists({
    instituteId: auth.instituteId,
    branchId: body.branchId,
    code
  });
  if (duplicate) {
    throw new AppError(
      409,
      'CLASS_CODE_EXISTS',
      `Class/Batch code ${code} already exists in this branch`
    );
  }

  const batch = await ClassBatchModel.create({
    instituteId: auth.instituteId,
    branchId: body.branchId,
    name: body.name,
    code,
    academicYear: body.academicYear,
    capacity: body.capacity,
    status: 'ACTIVE'
  });

  await recordAuditLog({
    instituteId: auth.instituteId,
    branchId: body.branchId,
    actorUserId: auth.userId,
    actorRole: 'OWNER',
    action: 'CLASS_BATCH_CREATED',
    targetType: 'ClassBatch',
    targetId: batch._id.toString(),
    metadata: { code: batch.code, name: batch.name }
  });

  res.status(201).json({
    success: true,
    data: {
      id: batch._id.toString(),
      instituteId: batch.instituteId.toString(),
      branchId: batch.branchId.toString(),
      branchName: branch.name,
      name: batch.name,
      code: batch.code,
      academicYear: batch.academicYear,
      capacity: batch.capacity,
      status: batch.status,
      studentCount: 0
    }
  });
});

classRouter.patch(
  '/:classId',
  validateRequest({ params: classParamsSchema, body: updateClassSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const params = getValidatedParams<z.infer<typeof classParamsSchema>>(req);
    const body = getValidatedBody<z.infer<typeof updateClassSchema>>(req);
    assertValidObjectId(params.classId, 'classId');

    const batch = await ClassBatchModel.findOne({
      _id: params.classId,
      instituteId: auth.instituteId
    });
    if (!batch) {
      throw new AppError(404, 'CLASS_BATCH_NOT_FOUND', 'Class/Batch not found in your institute');
    }

    if (body.code !== undefined) {
      const code = body.code.toUpperCase();
      if (code !== batch.code) {
        const dup = await ClassBatchModel.exists({
          instituteId: auth.instituteId,
          branchId: batch.branchId,
          code,
          _id: { $ne: batch._id }
        });
        if (dup) {
          throw new AppError(
            409,
            'CLASS_CODE_EXISTS',
            `Class/Batch code ${code} already exists in this branch`
          );
        }
        batch.code = code;
      }
    }

    if (body.name !== undefined) batch.name = body.name;
    if (body.academicYear !== undefined) batch.academicYear = body.academicYear;
    if (body.capacity !== undefined) batch.capacity = body.capacity;
    if (body.status !== undefined) batch.status = body.status;

    await batch.save();
    await recordAuditLog({
      instituteId: auth.instituteId,
      branchId: batch.branchId.toString(),
      actorUserId: auth.userId,
      actorRole: 'OWNER',
      action: 'CLASS_BATCH_UPDATED',
      targetType: 'ClassBatch',
      targetId: batch._id.toString()
    });

    res.status(200).json({
      success: true,
      data: {
        id: batch._id.toString(),
        instituteId: batch.instituteId.toString(),
        branchId: batch.branchId.toString(),
        name: batch.name,
        code: batch.code,
        academicYear: batch.academicYear,
        capacity: batch.capacity,
        status: batch.status
      }
    });
  }
);
