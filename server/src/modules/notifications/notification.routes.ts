import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { getOwnerAuth, requireOwnerContext } from '../../middleware/authorize.js';
import {
  getValidatedBody,
  getValidatedQuery,
  validateRequest
} from '../../middleware/validate.js';
import { listNotificationLogs, paymentReminderJob } from './notification.service.js';

const reminderSchema = z.object({
  studentFeeId: z.string().min(1),
  channels: z.array(z.enum(['WHATSAPP', 'SMS'])).min(1).default(['WHATSAPP']),
  recipientTargets: z
    .array(z.enum(['STUDENT', 'GUARDIAN']))
    .min(1)
    .default(['STUDENT', 'GUARDIAN'])
});

const logsQuerySchema = z.object({
  studentId: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).optional().default(30)
});

export const notificationRouter = Router();

notificationRouter.use(authenticate, requireOwnerContext);

notificationRouter.post(
  '/payment-reminders',
  validateRequest({ body: reminderSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const body = getValidatedBody<z.infer<typeof reminderSchema>>(req);
    const idempotencyKey = req.header('Idempotency-Key') ?? req.header('idempotency-key');
    const result = await paymentReminderJob.sendFeeDueReminder({
      instituteId: auth.instituteId,
      actorUserId: auth.userId,
      studentFeeId: body.studentFeeId,
      channels: body.channels,
      recipientTargets: body.recipientTargets,
      idempotencyKey
    });
    res.status(200).json({ success: true, data: result });
  }
);

notificationRouter.get('/logs', validateRequest({ query: logsQuerySchema }), async (req, res) => {
  const auth = getOwnerAuth(req);
  const query = getValidatedQuery<z.infer<typeof logsQuerySchema>>(req);
  const logs = await listNotificationLogs({
    instituteId: auth.instituteId,
    studentId: query.studentId,
    limit: query.limit
  });
  res.status(200).json({ success: true, data: logs });
});
