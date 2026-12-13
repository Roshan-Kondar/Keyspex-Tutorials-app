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
import { ACCOUNT_STATUSES, FEE_MODES, FEE_SOURCE_TYPES } from '../../models/enums.js';
import {
  assignStudentFee,
  createFeePlan,
  listFeePlans,
  listStudentFees,
  updateFeePlan
} from './fee.service.js';

const planListQuerySchema = z.object({
  branchId: z.string().optional().default('ALL'),
  status: z.enum([...ACCOUNT_STATUSES, 'ALL']).optional().default('ALL')
});

const createPlanSchema = z.object({
  branchId: z.string().nullable().optional(),
  classBatchId: z.string().nullable().optional(),
  name: z.string().trim().min(2).max(140),
  description: z.string().trim().max(400).optional(),
  amountPaise: z.number().int().positive(),
  defaultMode: z.enum(FEE_MODES).default('FULL')
});

const updatePlanSchema = z.object({
  name: z.string().trim().min(2).max(140).optional(),
  description: z.string().trim().max(400).optional(),
  amountPaise: z.number().int().positive().optional(),
  defaultMode: z.enum(FEE_MODES).optional(),
  status: z.enum(ACCOUNT_STATUSES).optional()
});

const planParamsSchema = z.object({
  planId: z.string().min(1)
});

const listFeesQuerySchema = z.object({
  branchId: z.string().optional().default('ALL'),
  studentId: z.string().optional(),
  status: z.enum(['PENDING', 'PARTIAL', 'PAID', 'OVERDUE', 'ALL']).optional().default('ALL'),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20)
});

const studentParamsSchema = z.object({
  studentId: z.string().min(1)
});

const assignFeeSchema = z.object({
  sourceType: z.enum(FEE_SOURCE_TYPES),
  feePlanId: z.string().optional(),
  title: z.string().trim().min(2).max(160).optional(),
  totalAmountPaise: z.number().int().positive().optional(),
  paymentMode: z.enum(FEE_MODES),
  dueDate: z.coerce.date().optional(),
  installments: z
    .array(
      z.object({
        label: z.string().trim().min(1).max(100),
        dueDate: z.coerce.date(),
        amountPaise: z.number().int().positive()
      })
    )
    .optional(),
  notes: z.string().trim().max(600).optional()
});

export const feeRouter = Router();
export const studentFeeNestedRouter = Router();

feeRouter.use(authenticate, requireOwnerContext);
studentFeeNestedRouter.use(authenticate, requireOwnerContext);

feeRouter.get('/', validateRequest({ query: listFeesQuerySchema }), async (req, res) => {
  const auth = getOwnerAuth(req);
  const query = getValidatedQuery<z.infer<typeof listFeesQuerySchema>>(req);
  const data = await listStudentFees({
    instituteId: auth.instituteId,
    ...query
  });
  res.status(200).json({ success: true, data });
});

feeRouter.get('/plans', validateRequest({ query: planListQuerySchema }), async (req, res) => {
  const auth = getOwnerAuth(req);
  const query = getValidatedQuery<z.infer<typeof planListQuerySchema>>(req);
  const plans = await listFeePlans({
    instituteId: auth.instituteId,
    branchId: query.branchId,
    status: query.status
  });
  res.status(200).json({ success: true, data: plans });
});

feeRouter.post('/plans', validateRequest({ body: createPlanSchema }), async (req, res) => {
  const auth = getOwnerAuth(req);
  const body = getValidatedBody<z.infer<typeof createPlanSchema>>(req);
  const plan = await createFeePlan({
    instituteId: auth.instituteId,
    actorUserId: auth.userId,
    ...body
  });
  res.status(201).json({ success: true, data: plan });
});

feeRouter.patch(
  '/plans/:planId',
  validateRequest({ params: planParamsSchema, body: updatePlanSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const params = getValidatedParams<z.infer<typeof planParamsSchema>>(req);
    const body = getValidatedBody<z.infer<typeof updatePlanSchema>>(req);
    const plan = await updateFeePlan({
      instituteId: auth.instituteId,
      actorUserId: auth.userId,
      planId: params.planId,
      ...body
    });
    res.status(200).json({ success: true, data: plan });
  }
);

studentFeeNestedRouter.get(
  '/:studentId/fees',
  validateRequest({ params: studentParamsSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const params = getValidatedParams<z.infer<typeof studentParamsSchema>>(req);
    const fees = await listStudentFees({
      instituteId: auth.instituteId,
      studentId: params.studentId,
      limit: 100
    });
    res.status(200).json({ success: true, data: fees.items });
  }
);

studentFeeNestedRouter.post(
  '/:studentId/fees',
  validateRequest({ params: studentParamsSchema, body: assignFeeSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const params = getValidatedParams<z.infer<typeof studentParamsSchema>>(req);
    const body = getValidatedBody<z.infer<typeof assignFeeSchema>>(req);
    const created = await assignStudentFee({
      instituteId: auth.instituteId,
      actorUserId: auth.userId,
      studentId: params.studentId,
      ...body
    });
    res.status(201).json({ success: true, data: created });
  }
);
