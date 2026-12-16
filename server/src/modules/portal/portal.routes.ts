import { Router, type Response, type NextFunction } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import {
  getParentAuth,
  getPortalAuth,
  getStudentAuth,
  requireParentContext,
  requirePortalContext,
  requireStudentContext
} from '../../middleware/authorize.js';
import {
  getValidatedParams,
  getValidatedQuery,
  validateRequest
} from '../../middleware/validate.js';
import { EXAM_TYPES } from '../../models/Assessment.js';
import { ATTENDANCE_STATUSES } from '../../models/AttendanceRecord.js';
import { DAYS_OF_WEEK } from '../../models/enums.js';
import { FEEDBACK_CATEGORIES } from '../../models/StudentFeedback.js';
import { MATERIAL_TYPES } from '../../models/StudyMaterial.js';
import type { PortalAuthContext } from '../../types/express.js';
import { portalService } from './portal.service.js';

const optionalStudentQuerySchema = z.object({
  studentId: z.string().optional()
});

const studentParamsSchema = z.object({
  studentId: z.string().min(1)
});

const paymentParamsSchema = z.object({
  paymentId: z.string().min(1)
});

const parentReceiptParamsSchema = z.object({
  studentId: z.string().min(1),
  paymentId: z.string().min(1)
});

const materialParamsSchema = z.object({
  materialId: z.string().min(1)
});

const notificationParamsSchema = z.object({
  notificationId: z.string().min(1)
});

const calendarQuerySchema = z.object({
  studentId: z.string().optional(),
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Month must be in YYYY-MM format')
    .optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format')
    .optional(),
  status: z.enum([...ATTENDANCE_STATUSES, 'ALL']).optional().default('ALL'),
  filter: z
    .enum(['ALL', 'ATTENDANCE', 'EXAMS', 'TASKS', 'TIMETABLE'])
    .optional()
    .default('ALL')
});

const marksQuerySchema = z.object({
  studentId: z.string().optional(),
  subjectId: z.string().optional(),
  examType: z.enum([...EXAM_TYPES, 'ALL']).optional().default('ALL'),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20)
});

const reviewsQuerySchema = z.object({
  studentId: z.string().optional(),
  category: z.enum([...FEEDBACK_CATEGORIES, 'ALL']).optional().default('ALL'),
  subjectId: z.string().optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20)
});

const timetableQuerySchema = z.object({
  studentId: z.string().optional(),
  dayOfWeek: z.enum([...DAYS_OF_WEEK, 'ALL']).optional().default('ALL')
});

const materialsQuerySchema = z.object({
  studentId: z.string().optional(),
  subjectId: z.string().optional(),
  materialType: z.enum([...MATERIAL_TYPES, 'ALL']).optional().default('ALL'),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20)
});

const downloadQuerySchema = z.object({
  studentId: z.string().optional(),
  disposition: z.enum(['attachment', 'inline']).optional().default('attachment')
});

const notificationsQuerySchema = z.object({
  studentId: z.string().optional(),
  unreadOnly: z
    .enum(['true', 'false'])
    .optional()
    .transform((val) => val === 'true'),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20)
});

async function streamMaterialDownload(
  actor: PortalAuthContext,
  materialId: string,
  disposition: 'attachment' | 'inline',
  studentId: string | undefined,
  res: Response,
  next: NextFunction
) {
  const file = await portalService.getMaterialDownload(actor, materialId, studentId);
  const safeName = file.fileName.replace(/["\r\n\\/]/g, '_');

  res.setHeader('Content-Type', file.mimeType);
  res.setHeader('Content-Length', String(file.sizeBytes));
  res.setHeader('Content-Disposition', `${disposition}; filename="${safeName}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');

  file.stream.on('error', next);
  file.stream.pipe(res);
}

// --- Unified Encapsulated Portal Router (/api/v1/portal/*) ---

export const portalRouter = Router();
portalRouter.use(authenticate, requirePortalContext);

portalRouter.get('/context', async (req, res) => {
  const auth = getPortalAuth(req);
  const data = await portalService.getContext(auth);
  res.status(200).json({ success: true, data });
});

portalRouter.get(
  '/profile',
  validateRequest({ query: optionalStudentQuerySchema }),
  async (req, res) => {
    const auth = getPortalAuth(req);
    const query = getValidatedQuery<z.infer<typeof optionalStudentQuerySchema>>(req);
    const data = await portalService.getProfile(auth, query.studentId);
    res.status(200).json({ success: true, data });
  }
);

portalRouter.get(
  '/home',
  validateRequest({ query: optionalStudentQuerySchema }),
  async (req, res) => {
    const auth = getPortalAuth(req);
    const query = getValidatedQuery<z.infer<typeof optionalStudentQuerySchema>>(req);
    const data = await portalService.getHome(auth, query.studentId);
    res.status(200).json({ success: true, data });
  }
);

portalRouter.get(
  '/calendar',
  validateRequest({ query: calendarQuerySchema }),
  async (req, res) => {
    const auth = getPortalAuth(req);
    const query = getValidatedQuery<z.infer<typeof calendarQuerySchema>>(req);
    const data = await portalService.getCalendar(auth, query, query.studentId);
    res.status(200).json({ success: true, data });
  }
);

portalRouter.get(
  '/marks',
  validateRequest({ query: marksQuerySchema }),
  async (req, res) => {
    const auth = getPortalAuth(req);
    const query = getValidatedQuery<z.infer<typeof marksQuerySchema>>(req);
    const data = await portalService.getMarks(auth, query, query.studentId);
    res.status(200).json({ success: true, data });
  }
);

portalRouter.get(
  '/reviews',
  validateRequest({ query: reviewsQuerySchema }),
  async (req, res) => {
    const auth = getPortalAuth(req);
    const query = getValidatedQuery<z.infer<typeof reviewsQuerySchema>>(req);
    const data = await portalService.getReviews(auth, query, query.studentId);
    res.status(200).json({ success: true, data });
  }
);

portalRouter.get(
  '/timetable',
  validateRequest({ query: timetableQuerySchema }),
  async (req, res) => {
    const auth = getPortalAuth(req);
    const query = getValidatedQuery<z.infer<typeof timetableQuerySchema>>(req);
    const data = await portalService.getTimetable(auth, query.dayOfWeek, query.studentId);
    res.status(200).json({ success: true, data });
  }
);

portalRouter.get(
  '/materials',
  validateRequest({ query: materialsQuerySchema }),
  async (req, res) => {
    const auth = getPortalAuth(req);
    const query = getValidatedQuery<z.infer<typeof materialsQuerySchema>>(req);
    const data = await portalService.getMaterials(auth, query, query.studentId);
    res.status(200).json({ success: true, data });
  }
);

portalRouter.get(
  '/materials/:materialId/download',
  validateRequest({ params: materialParamsSchema, query: downloadQuerySchema }),
  async (req, res, next) => {
    const auth = getPortalAuth(req);
    const params = getValidatedParams<z.infer<typeof materialParamsSchema>>(req);
    const query = getValidatedQuery<z.infer<typeof downloadQuerySchema>>(req);
    await streamMaterialDownload(
      auth,
      params.materialId,
      query.disposition,
      query.studentId,
      res,
      next
    );
  }
);

portalRouter.get(
  '/fees',
  validateRequest({ query: optionalStudentQuerySchema }),
  async (req, res) => {
    const auth = getPortalAuth(req);
    const query = getValidatedQuery<z.infer<typeof optionalStudentQuerySchema>>(req);
    const data = await portalService.getFees(auth, query.studentId);
    res.status(200).json({ success: true, data });
  }
);

portalRouter.get(
  '/payments/:paymentId/receipt',
  validateRequest({ params: paymentParamsSchema, query: optionalStudentQuerySchema }),
  async (req, res) => {
    const auth = getPortalAuth(req);
    const params = getValidatedParams<z.infer<typeof paymentParamsSchema>>(req);
    const query = getValidatedQuery<z.infer<typeof optionalStudentQuerySchema>>(req);
    const data = await portalService.getPaymentReceipt(auth, params.paymentId, query.studentId);
    res.status(200).json({ success: true, data });
  }
);

portalRouter.get(
  '/notifications',
  validateRequest({ query: notificationsQuerySchema }),
  async (req, res) => {
    const auth = getPortalAuth(req);
    const query = getValidatedQuery<z.infer<typeof notificationsQuerySchema>>(req);
    const data = await portalService.getNotifications(auth, query, false);
    res.status(200).json({ success: true, data });
  }
);

portalRouter.patch(
  '/notifications/:notificationId/read',
  validateRequest({ params: notificationParamsSchema }),
  async (req, res) => {
    const auth = getPortalAuth(req);
    const params = getValidatedParams<z.infer<typeof notificationParamsSchema>>(req);
    const data = await portalService.markNotificationRead(auth, params.notificationId);
    res.status(200).json({ success: true, data });
  }
);

portalRouter.post('/notifications/read-all', async (req, res) => {
  const auth = getPortalAuth(req);
  const data = await portalService.markAllNotificationsRead(auth);
  res.status(200).json({ success: true, data });
});

// --- Backward-Compatible /api/v1/student/* Alias Router ---

export const studentPortalRouter = Router();
studentPortalRouter.use(authenticate, requireStudentContext);

studentPortalRouter.get('/home', async (req, res) => {
  const data = await portalService.getHome(getStudentAuth(req));
  res.status(200).json({ success: true, data });
});

studentPortalRouter.get('/profile', async (req, res) => {
  const data = await portalService.getProfile(getStudentAuth(req));
  res.status(200).json({ success: true, data });
});

studentPortalRouter.get(
  '/calendar',
  validateRequest({ query: calendarQuerySchema }),
  async (req, res) => {
    const query = getValidatedQuery<z.infer<typeof calendarQuerySchema>>(req);
    const data = await portalService.getCalendar(getStudentAuth(req), query);
    res.status(200).json({ success: true, data });
  }
);

studentPortalRouter.get(
  '/timetable',
  validateRequest({ query: timetableQuerySchema }),
  async (req, res) => {
    const query = getValidatedQuery<z.infer<typeof timetableQuerySchema>>(req);
    const data = await portalService.getTimetable(getStudentAuth(req), query.dayOfWeek);
    res.status(200).json({ success: true, data });
  }
);

studentPortalRouter.get(
  '/marks',
  validateRequest({ query: marksQuerySchema }),
  async (req, res) => {
    const query = getValidatedQuery<z.infer<typeof marksQuerySchema>>(req);
    const data = await portalService.getMarks(getStudentAuth(req), query);
    res.status(200).json({ success: true, data });
  }
);

studentPortalRouter.get(
  '/materials',
  validateRequest({ query: materialsQuerySchema }),
  async (req, res) => {
    const query = getValidatedQuery<z.infer<typeof materialsQuerySchema>>(req);
    const data = await portalService.getMaterials(getStudentAuth(req), query);
    res.status(200).json({ success: true, data });
  }
);

studentPortalRouter.get(
  '/materials/:materialId/download',
  validateRequest({ params: materialParamsSchema, query: downloadQuerySchema }),
  async (req, res, next) => {
    const params = getValidatedParams<z.infer<typeof materialParamsSchema>>(req);
    const query = getValidatedQuery<z.infer<typeof downloadQuerySchema>>(req);
    await streamMaterialDownload(
      getStudentAuth(req),
      params.materialId,
      query.disposition,
      undefined,
      res,
      next
    );
  }
);

studentPortalRouter.get('/fees', async (req, res) => {
  const data = await portalService.getFees(getStudentAuth(req));
  res.status(200).json({ success: true, data });
});

studentPortalRouter.get(
  '/notifications',
  validateRequest({ query: notificationsQuerySchema }),
  async (req, res) => {
    const query = getValidatedQuery<z.infer<typeof notificationsQuerySchema>>(req);
    const data = await portalService.getNotifications(getStudentAuth(req), query, true);
    res.status(200).json({ success: true, data });
  }
);

studentPortalRouter.patch(
  '/notifications/:notificationId/read',
  validateRequest({ params: notificationParamsSchema }),
  async (req, res) => {
    const params = getValidatedParams<z.infer<typeof notificationParamsSchema>>(req);
    const data = await portalService.markNotificationRead(getStudentAuth(req), params.notificationId);
    res.status(200).json({ success: true, data });
  }
);

studentPortalRouter.post('/notifications/read-all', async (req, res) => {
  const data = await portalService.markAllNotificationsRead(getStudentAuth(req));
  res.status(200).json({ success: true, data });
});

// --- Backward-Compatible /api/v1/parent/* Alias Router ---

export const parentPortalRouter = Router();
parentPortalRouter.use(authenticate, requireParentContext);

parentPortalRouter.get('/children', async (req, res) => {
  const data = await portalService.getParentChildren(getParentAuth(req));
  res.status(200).json({ success: true, data });
});

parentPortalRouter.get('/profile', async (req, res) => {
  const data = await portalService.getProfile(getParentAuth(req));
  res.status(200).json({ success: true, data });
});

parentPortalRouter.get(
  '/children/:studentId/home',
  validateRequest({ params: studentParamsSchema }),
  async (req, res) => {
    const params = getValidatedParams<z.infer<typeof studentParamsSchema>>(req);
    const data = await portalService.getHome(getParentAuth(req), params.studentId);
    res.status(200).json({ success: true, data });
  }
);

parentPortalRouter.get(
  '/children/:studentId/calendar',
  validateRequest({ params: studentParamsSchema, query: calendarQuerySchema }),
  async (req, res) => {
    const params = getValidatedParams<z.infer<typeof studentParamsSchema>>(req);
    const query = getValidatedQuery<z.infer<typeof calendarQuerySchema>>(req);
    const data = await portalService.getCalendar(getParentAuth(req), query, params.studentId);
    res.status(200).json({ success: true, data });
  }
);

parentPortalRouter.get(
  '/children/:studentId/academics/marks',
  validateRequest({ params: studentParamsSchema, query: marksQuerySchema }),
  async (req, res) => {
    const params = getValidatedParams<z.infer<typeof studentParamsSchema>>(req);
    const query = getValidatedQuery<z.infer<typeof marksQuerySchema>>(req);
    const data = await portalService.getMarks(getParentAuth(req), query, params.studentId);
    res.status(200).json({ success: true, data });
  }
);

parentPortalRouter.get(
  '/children/:studentId/academics/reviews',
  validateRequest({ params: studentParamsSchema, query: reviewsQuerySchema }),
  async (req, res) => {
    const params = getValidatedParams<z.infer<typeof studentParamsSchema>>(req);
    const query = getValidatedQuery<z.infer<typeof reviewsQuerySchema>>(req);
    const data = await portalService.getReviews(getParentAuth(req), query, params.studentId);
    res.status(200).json({ success: true, data });
  }
);

parentPortalRouter.get(
  '/children/:studentId/academics/timetable',
  validateRequest({ params: studentParamsSchema, query: timetableQuerySchema }),
  async (req, res) => {
    const params = getValidatedParams<z.infer<typeof studentParamsSchema>>(req);
    const query = getValidatedQuery<z.infer<typeof timetableQuerySchema>>(req);
    const data = await portalService.getTimetable(
      getParentAuth(req),
      query.dayOfWeek,
      params.studentId
    );
    res.status(200).json({ success: true, data });
  }
);

parentPortalRouter.get(
  '/children/:studentId/fees',
  validateRequest({ params: studentParamsSchema }),
  async (req, res) => {
    const params = getValidatedParams<z.infer<typeof studentParamsSchema>>(req);
    const data = await portalService.getFees(getParentAuth(req), params.studentId);
    res.status(200).json({ success: true, data });
  }
);

parentPortalRouter.get(
  '/children/:studentId/payments/:paymentId/receipt',
  validateRequest({ params: parentReceiptParamsSchema }),
  async (req, res) => {
    const params = getValidatedParams<z.infer<typeof parentReceiptParamsSchema>>(req);
    const data = await portalService.getPaymentReceipt(
      getParentAuth(req),
      params.paymentId,
      params.studentId
    );
    res.status(200).json({ success: true, data });
  }
);

parentPortalRouter.get(
  '/notifications',
  validateRequest({ query: notificationsQuerySchema }),
  async (req, res) => {
    const query = getValidatedQuery<z.infer<typeof notificationsQuerySchema>>(req);
    const data = await portalService.getNotifications(getParentAuth(req), query, false);
    res.status(200).json({ success: true, data });
  }
);

parentPortalRouter.patch(
  '/notifications/:notificationId/read',
  validateRequest({ params: notificationParamsSchema }),
  async (req, res) => {
    const params = getValidatedParams<z.infer<typeof notificationParamsSchema>>(req);
    const data = await portalService.markNotificationRead(getParentAuth(req), params.notificationId);
    res.status(200).json({ success: true, data });
  }
);

parentPortalRouter.post('/notifications/read-all', async (req, res) => {
  const data = await portalService.markAllNotificationsRead(getParentAuth(req));
  res.status(200).json({ success: true, data });
});
