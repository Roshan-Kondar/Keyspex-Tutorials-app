import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { getStudentAuth, requireStudentContext } from '../../middleware/authorize.js';
import {
  getValidatedParams,
  getValidatedQuery,
  validateRequest
} from '../../middleware/validate.js';
import { EXAM_TYPES } from '../../models/Assessment.js';
import { DAYS_OF_WEEK } from '../../models/enums.js';
import { MATERIAL_TYPES } from '../../models/StudyMaterial.js';
import {
  getStudentCalendar,
  getStudentFees,
  getStudentHome,
  getStudentMarks,
  getStudentMaterialDownload,
  getStudentMaterials,
  getStudentNotifications,
  getStudentProfile,
  getStudentTimetable,
  markAllStudentNotificationsRead,
  markStudentNotificationRead
} from './student-portal.service.js';

const calendarQuerySchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Month must be in YYYY-MM format')
    .optional()
});

const timetableQuerySchema = z.object({
  dayOfWeek: z.enum([...DAYS_OF_WEEK, 'ALL']).optional().default('ALL')
});

const marksQuerySchema = z.object({
  subjectId: z.string().optional(),
  examType: z.enum([...EXAM_TYPES, 'ALL']).optional().default('ALL'),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20)
});

const materialsQuerySchema = z.object({
  subjectId: z.string().optional(),
  materialType: z.enum([...MATERIAL_TYPES, 'ALL']).optional().default('ALL'),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20)
});

const materialParamsSchema = z.object({
  materialId: z.string().min(1)
});

const downloadQuerySchema = z.object({
  disposition: z.enum(['attachment', 'inline']).optional().default('attachment')
});

const notificationsQuerySchema = z.object({
  unreadOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((val) => val === 'true'),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20)
});

const notificationParamsSchema = z.object({
  notificationId: z.string().min(1)
});

export const studentPortalRouter = Router();

studentPortalRouter.use(authenticate, requireStudentContext);

studentPortalRouter.get('/home', async (req, res) => {
  const auth = getStudentAuth(req);
  const data = await getStudentHome(auth);
  res.status(200).json({ success: true, data });
});

studentPortalRouter.get('/profile', async (req, res) => {
  const auth = getStudentAuth(req);
  const data = await getStudentProfile(auth);
  res.status(200).json({ success: true, data });
});

studentPortalRouter.get(
  '/calendar',
  validateRequest({ query: calendarQuerySchema }),
  async (req, res) => {
    const auth = getStudentAuth(req);
    const query = getValidatedQuery<z.infer<typeof calendarQuerySchema>>(req);
    const data = await getStudentCalendar(auth, query.month);
    res.status(200).json({ success: true, data });
  }
);

studentPortalRouter.get(
  '/timetable',
  validateRequest({ query: timetableQuerySchema }),
  async (req, res) => {
    const auth = getStudentAuth(req);
    const query = getValidatedQuery<z.infer<typeof timetableQuerySchema>>(req);
    const data = await getStudentTimetable(auth, query.dayOfWeek);
    res.status(200).json({ success: true, data });
  }
);

studentPortalRouter.get(
  '/marks',
  validateRequest({ query: marksQuerySchema }),
  async (req, res) => {
    const auth = getStudentAuth(req);
    const query = getValidatedQuery<z.infer<typeof marksQuerySchema>>(req);
    const data = await getStudentMarks(auth, query);
    res.status(200).json({ success: true, data });
  }
);

studentPortalRouter.get(
  '/materials',
  validateRequest({ query: materialsQuerySchema }),
  async (req, res) => {
    const auth = getStudentAuth(req);
    const query = getValidatedQuery<z.infer<typeof materialsQuerySchema>>(req);
    const data = await getStudentMaterials(auth, query);
    res.status(200).json({ success: true, data });
  }
);

studentPortalRouter.get(
  '/materials/:materialId/download',
  validateRequest({ params: materialParamsSchema, query: downloadQuerySchema }),
  async (req, res, next) => {
    const auth = getStudentAuth(req);
    const params = getValidatedParams<z.infer<typeof materialParamsSchema>>(req);
    const query = getValidatedQuery<z.infer<typeof downloadQuerySchema>>(req);

    const file = await getStudentMaterialDownload(auth, params.materialId);
    const safeName = file.fileName.replace(/["\r\n\\/]/g, '_');

    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Length', String(file.sizeBytes));
    res.setHeader('Content-Disposition', `${query.disposition}; filename="${safeName}"`);
    res.setHeader('X-Content-Type-Options', 'nosniff');

    file.stream.on('error', next);
    file.stream.pipe(res);
  }
);

studentPortalRouter.get('/fees', async (req, res) => {
  const auth = getStudentAuth(req);
  const data = await getStudentFees(auth);
  res.status(200).json({ success: true, data });
});

studentPortalRouter.get(
  '/notifications',
  validateRequest({ query: notificationsQuerySchema }),
  async (req, res) => {
    const auth = getStudentAuth(req);
    const query = getValidatedQuery<z.infer<typeof notificationsQuerySchema>>(req);
    const data = await getStudentNotifications(auth, query);
    res.status(200).json({ success: true, data });
  }
);

studentPortalRouter.patch(
  '/notifications/:notificationId/read',
  validateRequest({ params: notificationParamsSchema }),
  async (req, res) => {
    const auth = getStudentAuth(req);
    const params = getValidatedParams<z.infer<typeof notificationParamsSchema>>(req);
    const data = await markStudentNotificationRead(auth, params.notificationId);
    res.status(200).json({ success: true, data });
  }
);

studentPortalRouter.post('/notifications/read-all', async (req, res) => {
  const auth = getStudentAuth(req);
  const data = await markAllStudentNotificationsRead(auth);
  res.status(200).json({ success: true, data });
});
