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
import {
  exportOwnerManagedUsersCsv,
  issueOrResetManagedUserCredentials,
  listOwnerManagedUsers,
  updateManagedUserStatus
} from './user-management.service.js';

const managedRoles = ['STUDENT', 'TEACHER', 'PARENT'] as const;
const managedStatuses = ['ACTIVE', 'TEMP_PASSWORD', 'NOT_SET', 'INACTIVE'] as const;

const listUsersQuerySchema = z.object({
  role: z.enum([...managedRoles, 'ALL']).optional().default('ALL'),
  branchId: z.string().optional().default('ALL'),
  classBatchId: z.string().optional().default('ALL'),
  status: z.enum([...managedStatuses, 'ALL']).optional().default('ALL'),
  search: z.string().trim().max(100).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional().default('asc'),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(200).optional().default(50)
});

const exportUsersQuerySchema = z.object({
  role: z.enum([...managedRoles, 'ALL']).optional().default('ALL'),
  branchId: z.string().optional().default('ALL'),
  classBatchId: z.string().optional().default('ALL'),
  status: z.enum([...managedStatuses, 'ALL']).optional().default('ALL'),
  search: z.string().trim().max(100).optional(),
  sortOrder: z.enum(['asc', 'desc']).optional().default('asc')
});

const issueCredentialsBodySchema = z.object({
  role: z.enum(managedRoles),
  userId: z.string().min(1).optional(),
  studentId: z.string().min(1).optional(),
  teacherId: z.string().min(1).optional(),
  sendVia: z.enum(['NONE', 'SMS', 'WHATSAPP']).optional().default('NONE'),
  customPassword: z.string().trim().min(8).max(128).optional()
});

const userParamsSchema = z.object({
  userId: z.string().min(1)
});

const updateStatusBodySchema = z.object({
  status: z.enum(['ACTIVE', 'INACTIVE'])
});

export const userManagementRouter = Router();

// Strictly restricted to authenticated INSTITUTE OWNERS.
userManagementRouter.use(authenticate, requireOwnerContext);

userManagementRouter.get(
  '/',
  validateRequest({ query: listUsersQuerySchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const query = getValidatedQuery<z.infer<typeof listUsersQuerySchema>>(req);
    const data = await listOwnerManagedUsers({
      instituteId: auth.instituteId,
      ...query
    });
    res.status(200).json({ success: true, data });
  }
);

userManagementRouter.get(
  '/export.csv',
  validateRequest({ query: exportUsersQuerySchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const query = getValidatedQuery<z.infer<typeof exportUsersQuerySchema>>(req);
    const csv = await exportOwnerManagedUsersCsv({
      instituteId: auth.instituteId,
      actorUserId: auth.userId,
      ...query
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="keyspex-user-credentials.csv"');
    res.status(200).send(csv);
  }
);

userManagementRouter.post(
  '/credentials',
  validateRequest({ body: issueCredentialsBodySchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const body = getValidatedBody<z.infer<typeof issueCredentialsBodySchema>>(req);
    const data = await issueOrResetManagedUserCredentials({
      instituteId: auth.instituteId,
      actorUserId: auth.userId,
      ...body
    });
    res.status(200).json({ success: true, data });
  }
);

userManagementRouter.patch(
  '/:userId/status',
  validateRequest({ params: userParamsSchema, body: updateStatusBodySchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const params = getValidatedParams<z.infer<typeof userParamsSchema>>(req);
    const body = getValidatedBody<z.infer<typeof updateStatusBodySchema>>(req);
    const data = await updateManagedUserStatus({
      instituteId: auth.instituteId,
      actorUserId: auth.userId,
      userId: params.userId,
      status: body.status
    });
    res.status(200).json({ success: true, data });
  }
);
