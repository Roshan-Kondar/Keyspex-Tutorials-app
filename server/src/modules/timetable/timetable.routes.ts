import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { getOwnerAuth, requireOwnerContext } from '../../middleware/authorize.js';
import { AppError } from '../../middleware/errorHandler.js';
import {
  getValidatedBody,
  getValidatedParams,
  getValidatedQuery,
  validateRequest
} from '../../middleware/validate.js';
import { DAYS_OF_WEEK } from '../../models/enums.js';
import {
  archiveTimetableEntry,
  createTimetableEntry,
  listTimetableEntries,
  previewTimetableCsvImport,
  reviseTimetablePeriod
} from './timetable.service.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 2 * 1024 * 1024 }
});

const listQuerySchema = z.object({
  branchId: z.string().optional().default('ALL'),
  classBatchId: z.string().optional(),
  teacherId: z.string().optional(),
  dayOfWeek: z.enum(DAYS_OF_WEEK).optional(),
  periodLabel: z.string().optional(),
  status: z.enum(['ACTIVE', 'REVISED', 'ARCHIVED', 'ALL']).optional().default('ACTIVE')
});

const createEntrySchema = z.object({
  branchId: z.string().min(1),
  classBatchId: z.string().min(1),
  subjectId: z.string().min(1),
  teacherId: z.string().min(1),
  dayOfWeek: z.enum(DAYS_OF_WEEK),
  specificDate: z.coerce.date().optional(),
  startTime: z.string().regex(/^\d{2}:\d{2}$/),
  endTime: z.string().regex(/^\d{2}:\d{2}$/),
  room: z.string().trim().max(40).optional(),
  periodLabel: z.string().trim().min(1).max(80).default('Current Term'),
  effectiveFrom: z.coerce.date().default(() => new Date()),
  effectiveTo: z.coerce.date().optional()
});

const revisePeriodSchema = z.object({
  branchId: z.string().min(1),
  periodLabel: z.string().trim().min(1).max(80),
  effectiveFrom: z.coerce.date().default(() => new Date()),
  entries: z
    .array(
      z.object({
        classBatchId: z.string().min(1),
        subjectId: z.string().min(1),
        teacherId: z.string().min(1),
        dayOfWeek: z.enum(DAYS_OF_WEEK),
        startTime: z.string().regex(/^\d{2}:\d{2}$/),
        endTime: z.string().regex(/^\d{2}:\d{2}$/),
        room: z.string().trim().max(40).optional()
      })
    )
    .min(1)
});

const entryParamsSchema = z.object({
  entryId: z.string().min(1)
});

export const timetableRouter = Router();

timetableRouter.use(authenticate, requireOwnerContext);

timetableRouter.get('/', validateRequest({ query: listQuerySchema }), async (req, res) => {
  const auth = getOwnerAuth(req);
  const query = getValidatedQuery<z.infer<typeof listQuerySchema>>(req);
  const entries = await listTimetableEntries({
    instituteId: auth.instituteId,
    ...query
  });
  res.status(200).json({ success: true, data: entries });
});

timetableRouter.post('/', validateRequest({ body: createEntrySchema }), async (req, res) => {
  const auth = getOwnerAuth(req);
  const body = getValidatedBody<z.infer<typeof createEntrySchema>>(req);
  const entry = await createTimetableEntry({
    instituteId: auth.instituteId,
    actorUserId: auth.userId,
    ...body
  });
  res.status(201).json({ success: true, data: entry });
});

timetableRouter.post(
  '/revise-period',
  validateRequest({ body: revisePeriodSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const body = getValidatedBody<z.infer<typeof revisePeriodSchema>>(req);
    const result = await reviseTimetablePeriod({
      instituteId: auth.instituteId,
      actorUserId: auth.userId,
      ...body
    });
    res.status(200).json({ success: true, data: result });
  }
);

timetableRouter.post('/import/preview', upload.single('file'), async (req, res) => {
  const auth = getOwnerAuth(req);
  if (!req.file) {
    throw new AppError(400, 'FILE_REQUIRED', 'CSV timetable file is required');
  }
  const branchId = z.string().min(1).parse(req.body?.branchId);
  const preview = await previewTimetableCsvImport({
    instituteId: auth.instituteId,
    branchId,
    csvBuffer: req.file.buffer
  });
  res.status(200).json({ success: true, data: preview });
});

timetableRouter.patch(
  '/:entryId/archive',
  validateRequest({ params: entryParamsSchema }),
  async (req, res) => {
    const auth = getOwnerAuth(req);
    const params = getValidatedParams<z.infer<typeof entryParamsSchema>>(req);
    const archived = await archiveTimetableEntry(
      auth.instituteId,
      auth.userId,
      params.entryId
    );
    res.status(200).json({ success: true, data: archived });
  }
);
