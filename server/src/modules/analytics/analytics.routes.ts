import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { getOwnerAuth, requireOwnerContext } from '../../middleware/authorize.js';
import { getValidatedQuery, validateRequest } from '../../middleware/validate.js';
import { exportCollectionsCsv, getAnalyticsOverview } from './analytics.service.js';

const analyticsQuerySchema = z.object({
  branchId: z.string().optional().default('ALL'),
  fromDate: z.coerce.date().optional(),
  toDate: z.coerce.date().optional()
});

export const analyticsRouter = Router();

analyticsRouter.use(authenticate, requireOwnerContext);

analyticsRouter.get(
  '/overview',
  validateRequest({ query: analyticsQuerySchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const query = getValidatedQuery<z.infer<typeof analyticsQuerySchema>>(req);
    const overview = await getAnalyticsOverview({
      instituteId: auth.instituteId,
      branchId: query.branchId,
      fromDate: query.fromDate,
      toDate: query.toDate
    });
    res.status(200).json({ success: true, data: overview });
  }
);

analyticsRouter.get(
  '/collections/export.csv',
  validateRequest({ query: analyticsQuerySchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const query = getValidatedQuery<z.infer<typeof analyticsQuerySchema>>(req);
    const csv = await exportCollectionsCsv({
      instituteId: auth.instituteId,
      branchId: query.branchId,
      fromDate: query.fromDate,
      toDate: query.toDate
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="keyspex-collections.csv"');
    res.status(200).send(csv);
  }
);
