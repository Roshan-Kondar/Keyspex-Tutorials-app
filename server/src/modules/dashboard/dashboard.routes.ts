import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { getOwnerAuth, requireOwnerContext } from '../../middleware/authorize.js';
import { getValidatedQuery, validateRequest } from '../../middleware/validate.js';
import { getOwnerDashboardOverview } from './dashboard.service.js';

const dashboardQuerySchema = z.object({
  branchId: z.string().trim().min(1).optional().default('ALL'),
  fromDate: z.coerce.date().optional(),
  toDate: z.coerce.date().optional()
});

export const dashboardRouter = Router();

dashboardRouter.use(authenticate, requireOwnerContext);

dashboardRouter.get(
  '/overview',
  validateRequest({ query: dashboardQuerySchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const query = getValidatedQuery<z.infer<typeof dashboardQuerySchema>>(req);
    const overview = await getOwnerDashboardOverview({
      instituteId: auth.instituteId,
      branchId: query.branchId,
      fromDate: query.fromDate,
      toDate: query.toDate
    });
    res.status(200).json({ success: true, data: overview });
  }
);
