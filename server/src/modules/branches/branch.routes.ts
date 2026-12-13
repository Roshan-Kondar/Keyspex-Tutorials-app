import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { getOwnerAuth, requireOwnerContext } from '../../middleware/authorize.js';
import {
  getValidatedBody,
  getValidatedParams,
  getValidatedQuery,
  validateRequest
} from '../../middleware/validate.js';
import { BRANCH_STATUSES } from '../../models/enums.js';
import { createBranch, getBranchDetail, listBranches, updateBranch } from './branch.service.js';

const listQuerySchema = z.object({
  status: z.enum(['ACTIVE', 'ARCHIVED', 'ALL']).optional().default('ALL'),
  search: z.string().trim().max(100).optional()
});

const branchParamsSchema = z.object({
  branchId: z.string().min(1)
});

const createBranchSchema = z.object({
  name: z.string().trim().min(2).max(140),
  code: z
    .string()
    .trim()
    .min(2)
    .max(24)
    .regex(/^[A-Za-z0-9_-]+$/, 'Branch code must contain letters, numbers, - or _'),
  address: z.string().trim().min(3).max(300),
  city: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(20).optional(),
  email: z.email().optional()
});

const updateBranchSchema = z.object({
  name: z.string().trim().min(2).max(140).optional(),
  code: z
    .string()
    .trim()
    .min(2)
    .max(24)
    .regex(/^[A-Za-z0-9_-]+$/, 'Branch code must contain letters, numbers, - or _')
    .optional(),
  address: z.string().trim().min(3).max(300).optional(),
  city: z.string().trim().max(80).optional(),
  phone: z.string().trim().max(20).optional(),
  email: z.email().optional(),
  status: z.enum(BRANCH_STATUSES).optional()
});

export const branchRouter = Router();

branchRouter.use(authenticate, requireOwnerContext);

branchRouter.get('/', validateRequest({ query: listQuerySchema }), async (req, res) => {
  const auth = getOwnerAuth(req);
  const query = getValidatedQuery<z.infer<typeof listQuerySchema>>(req);
  const branches = await listBranches({
    instituteId: auth.instituteId,
    status: query.status,
    search: query.search
  });
  res.status(200).json({ success: true, data: branches });
});

branchRouter.post('/', validateRequest({ body: createBranchSchema }), async (req, res) => {
  const auth = getOwnerAuth(req);
  const body = getValidatedBody<z.infer<typeof createBranchSchema>>(req);
  const branch = await createBranch({
    instituteId: auth.instituteId,
    actorUserId: auth.userId,
    name: body.name,
    code: body.code,
    address: body.address,
    city: body.city,
    phone: body.phone,
    email: body.email
  });
  res.status(201).json({ success: true, data: branch });
});

branchRouter.get(
  '/:branchId',
  validateRequest({ params: branchParamsSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const params = getValidatedParams<z.infer<typeof branchParamsSchema>>(req);
    const branch = await getBranchDetail(auth.instituteId, params.branchId);
    res.status(200).json({ success: true, data: branch });
  }
);

branchRouter.patch(
  '/:branchId',
  validateRequest({ params: branchParamsSchema, body: updateBranchSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const params = getValidatedParams<z.infer<typeof branchParamsSchema>>(req);
    const body = getValidatedBody<z.infer<typeof updateBranchSchema>>(req);
    const branch = await updateBranch({
      instituteId: auth.instituteId,
      actorUserId: auth.userId,
      branchId: params.branchId,
      ...body
    });
    res.status(200).json({ success: true, data: branch });
  }
);
