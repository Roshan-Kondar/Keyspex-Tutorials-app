import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { requireRoles } from '../../middleware/authorize.js';
import { getValidatedBody, validateRequest } from '../../middleware/validate.js';
import { provisionOwnerAccount } from '../auth/auth.service.js';

const provisionOwnerSchema = z.object({
  ownerName: z.string().trim().min(2).max(120),
  ownerEmail: z.email(),
  ownerPhone: z.string().trim().min(7).max(20).optional(),
  password: z
    .string()
    .min(10, 'Password must be at least 10 characters')
    .max(128),
  instituteName: z.string().trim().min(2).max(160),
  instituteAddress: z.string().trim().max(400).optional(),
  initialBranch: z
    .object({
      name: z.string().trim().min(2).max(140),
      code: z
        .string()
        .trim()
        .min(2)
        .max(24)
        .regex(/^[A-Za-z0-9_-]+$/, 'Branch code must be alphanumeric'),
      address: z.string().trim().min(3).max(300),
      city: z.string().trim().max(80).optional(),
      phone: z.string().trim().max(20).optional()
    })
    .optional()
});

export const adminRouter = Router();

adminRouter.use(authenticate, requireRoles('SUPER_ADMIN'));

/**
 * Super Admin provisions an Owner account and its associated Institute.
 * Owners themselves are strictly forbidden from accessing this endpoint.
 */
adminRouter.post(
  '/owners',
  validateRequest({ body: provisionOwnerSchema }),
  async (req, res) => {
    const body = getValidatedBody<z.infer<typeof provisionOwnerSchema>>(req);
    const result = await provisionOwnerAccount({
      actorUserId: req.auth!.userId,
      ownerName: body.ownerName,
      ownerEmail: body.ownerEmail,
      ownerPhone: body.ownerPhone,
      password: body.password,
      instituteName: body.instituteName,
      instituteAddress: body.instituteAddress,
      initialBranch: body.initialBranch
    });

    res.status(201).json({ success: true, data: result });
  }
);
