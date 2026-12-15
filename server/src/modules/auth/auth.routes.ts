import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { getOwnerAuth, requireOwnerContext } from '../../middleware/authorize.js';
import { authRateLimiter } from '../../middleware/rateLimit.js';
import { getValidatedBody, validateRequest } from '../../middleware/validate.js';
import { AppError } from '../../middleware/errorHandler.js';
import { BranchModel } from '../../models/Branch.js';
import { InstituteModel } from '../../models/Institute.js';
import { UserModel } from '../../models/User.js';
import { recordAuditLog } from '../audit/audit.service.js';
import { loginWithPassword, changeUserPassword, logoutSession, rotateRefreshToken } from './auth.service.js';

const loginSchema = z
  .object({
    identifier: z.string().trim().min(2).max(254).optional(),
    email: z.email().optional(),
    password: z.string().min(1).max(128)
  })
  .refine((data) => Boolean(data.identifier || data.email), {
    message: 'Login ID or email is required',
    path: ['identifier']
  });

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1).max(128),
  newPassword: z.string().min(8).max(128)
});

const refreshSchema = z.object({
  refreshToken: z.string().min(16).max(512)
});

const logoutSchema = z.object({
  refreshToken: z.string().min(16).max(512).optional(),
  allSessions: z.boolean().optional()
});

const updateInstituteSchema = z.object({
  name: z.string().trim().min(2).max(160).optional(),
  contactEmail: z.email().optional(),
  contactPhone: z.string().trim().min(7).max(20).optional(),
  address: z.string().trim().max(400).optional(),
  settings: z
    .object({
      studentCodePrefix: z
        .string()
        .trim()
        .min(2)
        .max(12)
        .regex(/^[A-Za-z0-9]+$/, 'Prefix must be alphanumeric')
        .optional(),
      duplicateMatchStrategy: z.enum(['CODE_OR_PHONE_NAME', 'CODE_ONLY']).optional(),
      upiMerchantVpa: z.string().trim().max(120).optional(),
      upiMerchantName: z.string().trim().min(2).max(120).optional(),
      reminderPolicy: z
        .object({
          enabled: z.boolean().optional(),
          daysBeforeDue: z.number().int().min(0).max(30).optional(),
          repeatIntervalDays: z.number().int().min(1).max(60).optional()
        })
        .optional()
    })
    .optional()
});

export const authRouter = Router();
export const ownerRouter = Router();

authRouter.post(
  '/login',
  authRateLimiter,
  validateRequest({ body: loginSchema }),
  async (req, res) => {
    const body = getValidatedBody<z.infer<typeof loginSchema>>(req);
    const identifier = body.identifier ?? body.email!;
    const result = await loginWithPassword(identifier, body.password);
    res.status(200).json({ success: true, data: result });
  }
);

authRouter.post(
  '/change-password',
  authenticate,
  authRateLimiter,
  validateRequest({ body: changePasswordSchema }),
  async (req, res) => {
    const body = getValidatedBody<z.infer<typeof changePasswordSchema>>(req);
    const result = await changeUserPassword({
      userId: req.auth!.userId,
      currentPassword: body.currentPassword,
      newPassword: body.newPassword
    });
    res.status(200).json({ success: true, data: result });
  }
);

authRouter.post(
  '/refresh',
  authRateLimiter,
  validateRequest({ body: refreshSchema }),
  async (req, res) => {
    const body = getValidatedBody<z.infer<typeof refreshSchema>>(req);
    const result = await rotateRefreshToken(body.refreshToken);
    res.status(200).json({ success: true, data: result });
  }
);

authRouter.post('/logout', validateRequest({ body: logoutSchema }), async (req, res) => {
  const body = getValidatedBody<z.infer<typeof logoutSchema>>(req);
  await logoutSession({
    userId: req.auth?.userId,
    refreshToken: body.refreshToken,
    allSessions: body.allSessions
  });
  res.status(200).json({ success: true, data: { loggedOut: true } });
});

ownerRouter.use(authenticate, requireOwnerContext);

ownerRouter.get('/profile', async (req, res) => {
  const auth = getOwnerAuth(req);
  const [user, institute, activeBranchesCount, totalBranchesCount] = await Promise.all([
    UserModel.findById(auth.userId).lean(),
    InstituteModel.findById(auth.instituteId).lean(),
    BranchModel.countDocuments({ instituteId: auth.instituteId, status: 'ACTIVE' }),
    BranchModel.countDocuments({ instituteId: auth.instituteId })
  ]);

  if (!user || !institute) {
    throw new AppError(404, 'PROFILE_NOT_FOUND', 'Owner profile or institute not found');
  }

  res.status(200).json({
    success: true,
    data: {
      owner: {
        id: user._id.toString(),
        name: user.name,
        email: user.email ??'',
        phone: user.phone,
        role: user.role,
        lastLoginAt: user.lastLoginAt
      },
      institute: {
        id: institute._id.toString(),
        name: institute.name,
        contactEmail: institute.contactEmail,
        contactPhone: institute.contactPhone,
        address: institute.address,
        currency: institute.currency,
        status: institute.status,
        settings: institute.settings
      },
      branchSummary: {
        active: activeBranchesCount,
        total: totalBranchesCount
      }
    }
  });
});

ownerRouter.patch(
  '/institute',
  validateRequest({ body: updateInstituteSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const body = getValidatedBody<z.infer<typeof updateInstituteSchema>>(req);

    const institute = await InstituteModel.findById(auth.instituteId);
    if (!institute) {
      throw new AppError(404, 'INSTITUTE_NOT_FOUND', 'Institute not found');
    }

    if (body.name !== undefined) institute.name = body.name;
    if (body.contactEmail !== undefined) institute.contactEmail = body.contactEmail;
    if (body.contactPhone !== undefined) institute.contactPhone = body.contactPhone;
    if (body.address !== undefined) institute.address = body.address;

    if (body.settings) {
      if (body.settings.studentCodePrefix !== undefined) {
        institute.settings.studentCodePrefix = body.settings.studentCodePrefix.toUpperCase();
      }
      if (body.settings.duplicateMatchStrategy !== undefined) {
        institute.settings.duplicateMatchStrategy = body.settings.duplicateMatchStrategy;
      }
      if (body.settings.upiMerchantVpa !== undefined) {
        institute.settings.upiMerchantVpa = body.settings.upiMerchantVpa;
      }
      if (body.settings.upiMerchantName !== undefined) {
        institute.settings.upiMerchantName = body.settings.upiMerchantName;
      }
      if (body.settings.reminderPolicy) {
        if (body.settings.reminderPolicy.enabled !== undefined) {
          institute.settings.reminderPolicy.enabled = body.settings.reminderPolicy.enabled;
        }
        if (body.settings.reminderPolicy.daysBeforeDue !== undefined) {
          institute.settings.reminderPolicy.daysBeforeDue =
            body.settings.reminderPolicy.daysBeforeDue;
        }
        if (body.settings.reminderPolicy.repeatIntervalDays !== undefined) {
          institute.settings.reminderPolicy.repeatIntervalDays =
            body.settings.reminderPolicy.repeatIntervalDays;
        }
      }
    }

    await institute.save();

    await recordAuditLog({
      instituteId: auth.instituteId,
      actorUserId: auth.userId,
      actorRole: auth.role,
      action: 'INSTITUTE_UPDATED',
      targetType: 'Institute',
      targetId: institute._id.toString()
    });

    res.status(200).json({
      success: true,
      data: {
        id: institute._id.toString(),
        name: institute.name,
        contactEmail: institute.contactEmail,
        contactPhone: institute.contactPhone,
        address: institute.address,
        currency: institute.currency,
        settings: institute.settings
      }
    });
  }
);
