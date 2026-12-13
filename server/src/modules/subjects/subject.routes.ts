import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import {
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
import { ACCOUNT_STATUSES } from '../../models/enums.js';
import { SubjectModel } from '../../models/Subject.js';
import { recordAuditLog } from '../audit/audit.service.js';

const listQuerySchema = z.object({
  status: z.enum([...ACCOUNT_STATUSES, 'ALL']).optional().default('ALL'),
  search: z.string().trim().max(100).optional()
});

const subjectParamsSchema = z.object({
  subjectId: z.string().min(1)
});

const createSubjectSchema = z.object({
  name: z.string().trim().min(2).max(120),
  code: z
    .string()
    .trim()
    .min(2)
    .max(24)
    .regex(/^[A-Za-z0-9_-]+$/, 'Subject code must be alphanumeric (- or _)'),
  description: z.string().trim().max(300).optional()
});

const updateSubjectSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  code: z
    .string()
    .trim()
    .min(2)
    .max(24)
    .regex(/^[A-Za-z0-9_-]+$/, 'Subject code must be alphanumeric (- or _)')
    .optional(),
  description: z.string().trim().max(300).optional(),
  status: z.enum(['ACTIVE', 'INACTIVE']).optional()
});

export const subjectRouter = Router();

subjectRouter.use(authenticate, requireOwnerContext);

subjectRouter.get('/', validateRequest({ query: listQuerySchema }), async (req, res) => {
  const auth = getOwnerAuth(req);
  const query = getValidatedQuery<z.infer<typeof listQuerySchema>>(req);

  const filter: Record<string, unknown> = { instituteId: auth.instituteId };
  if (query.status !== 'ALL') {
    filter.status = query.status;
  }
  if (query.search) {
    const regex = new RegExp(query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
    filter.$or = [{ name: regex }, { code: regex }];
  }

  const subjects = await SubjectModel.find(filter).sort({ name: 1 }).lean();
  res.status(200).json({
    success: true,
    data: subjects.map((s) => ({
      id: s._id.toString(),
      instituteId: s.instituteId.toString(),
      name: s.name,
      code: s.code,
      description: s.description,
      status: s.status
    }))
  });
});

subjectRouter.post('/', validateRequest({ body: createSubjectSchema }), async (req, res) => {
  const auth = getOwnerAuth(req);
  const body = getValidatedBody<z.infer<typeof createSubjectSchema>>(req);
  const code = body.code.toUpperCase();

  const duplicate = await SubjectModel.exists({ instituteId: auth.instituteId, code });
  if (duplicate) {
    throw new AppError(409, 'SUBJECT_CODE_EXISTS', `Subject code ${code} already exists`);
  }

  const subject = await SubjectModel.create({
    instituteId: auth.instituteId,
    name: body.name,
    code,
    description: body.description,
    status: 'ACTIVE'
  });

  await recordAuditLog({
    instituteId: auth.instituteId,
    actorUserId: auth.userId,
    actorRole: 'OWNER',
    action: 'SUBJECT_CREATED',
    targetType: 'Subject',
    targetId: subject._id.toString(),
    metadata: { code: subject.code }
  });

  res.status(201).json({
    success: true,
    data: {
      id: subject._id.toString(),
      instituteId: subject.instituteId.toString(),
      name: subject.name,
      code: subject.code,
      description: subject.description,
      status: subject.status
    }
  });
});

subjectRouter.patch(
  '/:subjectId',
  validateRequest({ params: subjectParamsSchema, body: updateSubjectSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const params = getValidatedParams<z.infer<typeof subjectParamsSchema>>(req);
    const body = getValidatedBody<z.infer<typeof updateSubjectSchema>>(req);
    assertValidObjectId(params.subjectId, 'subjectId');

    const subject = await SubjectModel.findOne({
      _id: params.subjectId,
      instituteId: auth.instituteId
    });
    if (!subject) {
      throw new AppError(404, 'SUBJECT_NOT_FOUND', 'Subject not found in your institute');
    }

    if (body.code !== undefined) {
      const normalizedCode = body.code.toUpperCase();
      if (normalizedCode !== subject.code) {
        const dup = await SubjectModel.exists({
          instituteId: auth.instituteId,
          code: normalizedCode,
          _id: { $ne: subject._id }
        });
        if (dup) {
          throw new AppError(
            409,
            'SUBJECT_CODE_EXISTS',
            `Subject code ${normalizedCode} already exists`
          );
        }
        subject.code = normalizedCode;
      }
    }
    if (body.name !== undefined) subject.name = body.name;
    if (body.description !== undefined) subject.description = body.description;
    if (body.status !== undefined) subject.status = body.status;

    await subject.save();
    await recordAuditLog({
      instituteId: auth.instituteId,
      actorUserId: auth.userId,
      actorRole: 'OWNER',
      action: 'SUBJECT_UPDATED',
      targetType: 'Subject',
      targetId: subject._id.toString()
    });

    res.status(200).json({
      success: true,
      data: {
        id: subject._id.toString(),
        instituteId: subject.instituteId.toString(),
        name: subject.name,
        code: subject.code,
        description: subject.description,
        status: subject.status
      }
    });
  }
);
