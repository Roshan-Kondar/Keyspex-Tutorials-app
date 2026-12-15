import { Router } from 'express';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { getParentAuth, requireParentContext } from '../../middleware/authorize.js';
import {
  getValidatedParams,
  getValidatedQuery,
  validateRequest
} from '../../middleware/validate.js';
import { EXAM_TYPES } from '../../models/Assessment.js';
import { ATTENDANCE_STATUSES } from '../../models/AttendanceRecord.js';
import { DAYS_OF_WEEK } from '../../models/enums.js';
import { FEEDBACK_CATEGORIES } from '../../models/StudentFeedback.js';
import {
  getParentChildCalendar,
  getParentChildFees,
  getParentChildHome,
  getParentChildMarks,
  getParentChildren,
  getParentChildReviews,
  getParentChildTimetable,
  getParentNotifications,
  getParentPaymentReceipt,
  getParentProfile,
  markAllParentNotificationsRead,
  markParentNotificationRead
} from './parent-portal.service.js';

const studentParamsSchema = z.object({
  studentId: z.string().min(1)
});

const receiptParamsSchema = z.object({
  studentId: z.string().min(1),
  paymentId: z.string().min(1)
});

const notificationParamsSchema = z.object({
  notificationId: z.string().min(1)
});

const calendarQuerySchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Month must be in YYYY-MM format')
    .optional(),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format')
    .optional(),
  status: z.enum([...ATTENDANCE_STATUSES, 'ALL']).optional().default('ALL'),
  filter: z.enum(['ALL', 'ATTENDANCE', 'EXAMS']).optional().default('ALL')
});

const marksQuerySchema = z.object({
  subjectId: z.string().optional(),
  examType: z.enum([...EXAM_TYPES, 'ALL']).optional().default('ALL'),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20)
});

const reviewsQuerySchema = z.object({
  category: z.enum([...FEEDBACK_CATEGORIES, 'ALL']).optional().default('ALL'),
  subjectId: z.string().optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20)
});

const timetableQuerySchema = z.object({
  dayOfWeek: z.enum([...DAYS_OF_WEEK, 'ALL']).optional().default('ALL')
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

export const parentPortalRouter = Router();

parentPortalRouter.use(authenticate, requireParentContext);

parentPortalRouter.get('/children', async (req, res) => {
  const auth = getParentAuth(req);
  const data = await getParentChildren(auth);
  res.status(200).json({ success: true, data });
});

parentPortalRouter.get('/profile', async (req, res) => {
  const auth = getParentAuth(req);
  const data = await getParentProfile(auth);
  res.status(200).json({ success: true, data });
});

parentPortalRouter.get(
  '/children/:studentId/home',
  validateRequest({ params: studentParamsSchema }),
  async (req, res) => {
    const auth = getParentAuth(req);
    const params = getValidatedParams<z.infer<typeof studentParamsSchema>>(req);
    const data = await getParentChildHome(auth, params.studentId);
    res.status(200).json({ success: true, data });
  }
);

parentPortalRouter.get(
  '/children/:studentId/calendar',
  validateRequest({ params: studentParamsSchema, query: calendarQuerySchema }),
  async (req, res) => {
    const auth = getParentAuth(req);
    const params = getValidatedParams<z.infer<typeof studentParamsSchema>>(req);
    const query = getValidatedQuery<z.infer<typeof calendarQuerySchema>>(req);
    const data = await getParentChildCalendar(auth, params.studentId, query);
    res.status(200).json({ success: true, data });
  }
);

parentPortalRouter.get(
  '/children/:studentId/academics/marks',
  validateRequest({ params: studentParamsSchema, query: marksQuerySchema }),
  async (req, res) => {
    const auth = getParentAuth(req);
    const params = getValidatedParams<z.infer<typeof studentParamsSchema>>(req);
    const query = getValidatedQuery<z.infer<typeof marksQuerySchema>>(req);
    const data = await getParentChildMarks(auth, params.studentId, query);
    res.status(200).json({ success: true, data });
  }
);

parentPortalRouter.get(
  '/children/:studentId/academics/reviews',
  validateRequest({ params: studentParamsSchema, query: reviewsQuerySchema }),
  async (req, res) => {
    const auth = getParentAuth(req);
    const params = getValidatedParams<z.infer<typeof studentParamsSchema>>(req);
    const query = getValidatedQuery<z.infer<typeof reviewsQuerySchema>>(req);
    const data = await getParentChildReviews(auth, params.studentId, query);
    res.status(200).json({ success: true, data });
  }
);

parentPortalRouter.get(
  '/children/:studentId/academics/timetable',
  validateRequest({ params: studentParamsSchema, query: timetableQuerySchema }),
  async (req, res) => {
    const auth = getParentAuth(req);
    const params = getValidatedParams<z.infer<typeof studentParamsSchema>>(req);
    const query = getValidatedQuery<z.infer<typeof timetableQuerySchema>>(req);
    const data = await getParentChildTimetable(auth, params.studentId, query.dayOfWeek);
    res.status(200).json({ success: true, data });
  }
);

parentPortalRouter.get(
  '/children/:studentId/fees',
  validateRequest({ params: studentParamsSchema }),
  async (req, res) => {
    const auth = getParentAuth(req);
    const params = getValidatedParams<z.infer<typeof studentParamsSchema>>(req);
    const data = await getParentChildFees(auth, params.studentId);
    res.status(200).json({ success: true, data });
  }
);

parentPortalRouter.get(
  '/children/:studentId/payments/:paymentId/receipt',
  validateRequest({ params: receiptParamsSchema }),
  async (req, res) => {
    const auth = getParentAuth(req);
    const params = getValidatedParams<z.infer<typeof receiptParamsSchema>>(req);
    const data = await getParentPaymentReceipt(auth, params.studentId, params.paymentId);
    res.status(200).json({ success: true, data });
  }
);

parentPortalRouter.get(
  '/notifications',
  validateRequest({ query: notificationsQuerySchema }),
  async (req, res) => {
    const auth = getParentAuth(req);
    const query = getValidatedQuery<z.infer<typeof notificationsQuerySchema>>(req);
    const data = await getParentNotifications(auth, query);
    res.status(200).json({ success: true, data });
  }
);

parentPortalRouter.patch(
  '/notifications/:notificationId/read',
  validateRequest({ params: notificationParamsSchema }),
  async (req, res) => {
    const auth = getParentAuth(req);
    const params = getValidatedParams<z.infer<typeof notificationParamsSchema>>(req);
    const data = await markParentNotificationRead(auth, params.notificationId);
    res.status(200).json({ success: true, data });
  }
);

parentPortalRouter.post('/notifications/read-all', async (req, res) => {
  const auth = getParentAuth(req);
  const data = await markAllParentNotificationsRead(auth);
  res.status(200).json({ success: true, data });
});
