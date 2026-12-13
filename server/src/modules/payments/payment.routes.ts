import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { getOwnerAuth, requireOwnerContext } from '../../middleware/authorize.js';
import { sensitiveMutationRateLimiter } from '../../middleware/rateLimit.js';
import {
  getValidatedBody,
  getValidatedParams,
  getValidatedQuery,
  validateRequest
} from '../../middleware/validate.js';
import { PAYMENT_ENTRY_TYPES, PAYMENT_METHODS } from '../../models/enums.js';
import {
  getPaymentReceipt,
  listPayments,
  recordPayment,
  reversePayment
} from './payment.service.js';

const listQuerySchema = z.object({
  branchId: z.string().optional().default('ALL'),
  studentId: z.string().optional(),
  entryType: z.enum([...PAYMENT_ENTRY_TYPES, 'ALL']).optional().default('ALL'),
  method: z.enum([...PAYMENT_METHODS, 'ALL']).optional().default('ALL'),
  fromDate: z.coerce.date().optional(),
  toDate: z.coerce.date().optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20)
});

const recordPaymentSchema = z.object({
  studentFeeId: z.string().min(1),
  installmentId: z.string().optional(),
  amountPaise: z.number().int().positive(),
  method: z.enum(PAYMENT_METHODS),
  referenceNumber: z.string().trim().max(120).optional(),
  paidAt: z.coerce.date().optional(),
  notes: z.string().trim().max(500).optional()
});

const paymentParamsSchema = z.object({
  paymentId: z.string().min(1)
});

const reversePaymentSchema = z.object({
  reason: z.string().trim().min(3).max(500)
});

export const paymentRouter = Router();

paymentRouter.use(authenticate, requireOwnerContext);

paymentRouter.get('/', validateRequest({ query: listQuerySchema }), async (req, res) => {
  const auth = getOwnerAuth(req);
  const query = getValidatedQuery<z.infer<typeof listQuerySchema>>(req);
  const data = await listPayments({
    instituteId: auth.instituteId,
    ...query
  });
  res.status(200).json({ success: true, data });
});

paymentRouter.post(
  '/',
  sensitiveMutationRateLimiter,
  validateRequest({ body: recordPaymentSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const body = getValidatedBody<z.infer<typeof recordPaymentSchema>>(req);
    const idempotencyKey = req.header('Idempotency-Key') ?? req.header('idempotency-key');
    const result = await recordPayment({
      instituteId: auth.instituteId,
      actorUserId: auth.userId,
      ...body,
      idempotencyKey
    });
    res.status(result.statusCode).json(result.body);
  }
);

paymentRouter.post(
  '/:paymentId/reverse',
  sensitiveMutationRateLimiter,
  validateRequest({ params: paymentParamsSchema, body: reversePaymentSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const params = getValidatedParams<z.infer<typeof paymentParamsSchema>>(req);
    const body = getValidatedBody<z.infer<typeof reversePaymentSchema>>(req);
    const result = await reversePayment({
      instituteId: auth.instituteId,
      actorUserId: auth.userId,
      paymentId: params.paymentId,
      reason: body.reason
    });
    res.status(201).json({ success: true, data: result });
  }
);

paymentRouter.get(
  '/:paymentId/receipt',
  validateRequest({ params: paymentParamsSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const params = getValidatedParams<z.infer<typeof paymentParamsSchema>>(req);
    const receipt = await getPaymentReceipt(auth.instituteId, params.paymentId);
    res.status(200).json({ success: true, data: receipt });
  }
);
