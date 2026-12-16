import { Router, type NextFunction, type Request, type Response } from 'express';
import multer, { MulterError } from 'multer';
import { z } from 'zod';
import { authenticate } from '../../middleware/auth.js';
import { getTeacherAuth, requireTeacherContext } from '../../middleware/authorize.js';
import { AppError } from '../../middleware/errorHandler.js';
import {
  getValidatedBody,
  getValidatedParams,
  getValidatedQuery,
  validateRequest
} from '../../middleware/validate.js';
import { ASSESSMENT_STATUSES, EXAM_TYPES } from '../../models/Assessment.js';
import { DAYS_OF_WEEK } from '../../models/enums.js';
import { LECTURE_STATUSES } from '../../models/LectureLog.js';
import {
  FEEDBACK_CATEGORIES,
  FEEDBACK_SENTIMENTS,
  FEEDBACK_VISIBILITIES
} from '../../models/StudentFeedback.js';
import { MATERIAL_TYPES } from '../../models/StudyMaterial.js';
import {
  buildImportErrorCsv,
  confirmImportJob,
  createImportPreview,
  generateImportTemplate,
  getImportJob,
  updateImportMapping
} from '../imports/import.service.js';
import {
  archiveTeacherMaterial,
  createTeacherAssessment,
  createTeacherLectureLog,
  createTeacherStudentFeedback,
  downloadTeacherMaterial,
  getTeacherAssessmentDetail,
  getTeacherBatchSubjectProgress,
  getTeacherPortalHome,
  getTeacherPortalProfile,
  getTeacherStudentProgressDetail,
  getTeacherTimetable,
  listTeacherAssessments,
  listTeacherLectures,
  listTeacherMaterials,
  MAX_TEACHER_MATERIAL_BYTES,
  saveTeacherAssessmentMarks,
  updateTeacherLectureLog,
  uploadTeacherMaterial
} from './teacher-portal.service.js';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_TEACHER_MATERIAL_BYTES,
    files: 1
  }
});

function handleMaterialUploadMiddleware(req: Request, res: Response, next: NextFunction): void {
  upload.single('file')(req, res, (err: unknown) => {
    if (err instanceof MulterError) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        next(new AppError(413, 'FILE_TOO_LARGE', 'File exceeds the maximum 10 MB per-file limit'));
        return;
      }
      next(new AppError(400, 'UPLOAD_ERROR', err.message));
      return;
    }
    if (err) {
      next(err);
      return;
    }
    next();
  });
}

const timetableQuerySchema = z.object({
  dayOfWeek: z.enum(DAYS_OF_WEEK).optional(),
  classBatchId: z.string().optional().default('ALL'),
  dateKey: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'dateKey must be YYYY-MM-DD')
    .optional()
});

const listLecturesQuerySchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Month must be YYYY-MM')
    .optional(),
  classBatchId: z.string().optional().default('ALL'),
  subjectId: z.string().optional().default('ALL'),
  status: z.enum([...LECTURE_STATUSES, 'ALL']).optional().default('ALL'),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(30)
});

const createLectureSchema = z.object({
  classBatchId: z.string().min(1),
  subjectId: z.string().min(1),
  timetableEntryId: z.string().nullable().optional(),
  dateKey: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'dateKey must be YYYY-MM-DD'),
  startTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional(),
  endTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional(),
  durationMinutes: z.coerce.number().int().min(5).max(480).optional(),
  topicCovered: z.string().trim().min(2).max(200),
  notes: z.string().trim().max(1000).optional()
});

const lectureParamsSchema = z.object({
  lectureId: z.string().min(1)
});

const updateLectureSchema = z.object({
  topicCovered: z.string().trim().min(2).max(200).optional(),
  notes: z.string().trim().max(1000).optional(),
  durationMinutes: z.coerce.number().int().min(5).max(480).optional(),
  status: z.enum(LECTURE_STATUSES).optional()
});

const progressQuerySchema = z.object({
  classBatchId: z.string().min(1),
  subjectId: z.string().min(1),
  search: z.string().trim().max(100).optional()
});

const studentParamsSchema = z.object({
  studentId: z.string().min(1)
});

const studentProgressQuerySchema = z.object({
  subjectId: z.string().optional().default('ALL')
});

const feedbackBodySchema = z.object({
  subjectId: z.string().min(1).optional(),
  category: z.enum(FEEDBACK_CATEGORIES).default('ACADEMIC'),
  sentiment: z.enum(FEEDBACK_SENTIMENTS).default('POSITIVE'),
  title: z.string().trim().min(2).max(140),
  comment: z.string().trim().min(2).max(1500),
  visibility: z.enum(FEEDBACK_VISIBILITIES).default('PARENT_AND_STUDENT'),
  periodLabel: z.string().trim().max(60).optional(),
  ratings: z
    .object({
      discipline: z.coerce.number().int().min(1).max(5).optional(),
      participation: z.coerce.number().int().min(1).max(5).optional(),
      homework: z.coerce.number().int().min(1).max(5).optional()
    })
    .optional()
});

const listAssessmentsQuerySchema = z.object({
  classBatchId: z.string().optional().default('ALL'),
  subjectId: z.string().optional().default('ALL'),
  examType: z.enum([...EXAM_TYPES, 'ALL']).optional().default('ALL'),
  status: z.enum([...ASSESSMENT_STATUSES, 'ALL']).optional().default('ALL'),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20)
});

const createAssessmentSchema = z.object({
  classBatchId: z.string().min(1),
  subjectId: z.string().min(1),
  title: z.string().trim().min(2).max(140),
  examType: z.enum(EXAM_TYPES).default('CLASS_TEST'),
  examDate: z.coerce.date(),
  maxMarks: z.coerce.number().min(1).max(10000),
  passingMarks: z.coerce.number().min(0).max(10000).optional(),
  remarks: z.string().trim().max(400).optional(),
  status: z.enum(ASSESSMENT_STATUSES).optional().default('DRAFT')
});

const assessmentParamsSchema = z.object({
  assessmentId: z.string().min(1)
});

const saveMarksSchema = z.object({
  status: z.enum(ASSESSMENT_STATUSES).optional(),
  entries: z
    .array(
      z.object({
        studentId: z.string().min(1),
        obtainedMarks: z.number().min(0).nullable(),
        isAbsent: z.boolean().default(false),
        remarks: z.string().trim().max(300).optional()
      })
    )
    .min(1)
});

const listMaterialsQuerySchema = z.object({
  classBatchId: z.string().optional().default('ALL'),
  subjectId: z.string().optional().default('ALL'),
  materialType: z.enum([...MATERIAL_TYPES, 'ALL']).optional().default('ALL'),
  search: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).optional().default(1),
  limit: z.coerce.number().int().min(1).max(100).optional().default(20)
});

const uploadMaterialBodySchema = z.object({
  classBatchId: z.string().min(1),
  subjectId: z.string().min(1),
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(1000).optional(),
  materialType: z.enum(MATERIAL_TYPES),
  externalUrl: z.string().trim().max(1000).optional(),
  contentText: z.string().trim().max(5000).optional()
});

const materialParamsSchema = z.object({
  materialId: z.string().min(1)
});

const importUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 }
});

const teacherImportTemplateQuerySchema = z.object({
  format: z.enum(['csv', 'xlsx']).optional().default('csv')
});

const teacherImportPreviewBodySchema = z.object({
  classBatchId: z.string().min(1),
  mode: z.enum(['TEMPLATE', 'FLEXIBLE_MAPPING']).optional().default('FLEXIBLE_MAPPING'),
  importBehavior: z.enum(['CREATE_ONLY', 'UPDATE_EXISTING']).optional().default('CREATE_ONLY'),
  columnMapping: z.string().optional()
});

const teacherImportMappingBodySchema = z.object({
  columnMapping: z.record(z.string(), z.string()),
  importBehavior: z.enum(['CREATE_ONLY', 'UPDATE_EXISTING']).optional()
});

const teacherImportConfirmBodySchema = z.object({
  jobId: z.string().min(1)
});

const teacherImportJobParamsSchema = z.object({
  jobId: z.string().min(1)
});

export const teacherPortalRouter = Router();

teacherPortalRouter.use(authenticate, requireTeacherContext);

teacherPortalRouter.get('/profile', async (req, res) => {
  const auth = getTeacherAuth(req);
  const data = await getTeacherPortalProfile(auth);
  res.status(200).json({ success: true, data });
});

teacherPortalRouter.get('/home', async (req, res) => {
  const auth = getTeacherAuth(req);
  const data = await getTeacherPortalHome(auth);
  res.status(200).json({ success: true, data });
});

teacherPortalRouter.get(
  '/timetable',
  validateRequest({ query: timetableQuerySchema }),
  async (req, res) => {
    const auth = getTeacherAuth(req);
    const query = getValidatedQuery<z.infer<typeof timetableQuerySchema>>(req);
    const data = await getTeacherTimetable(auth, query);
    res.status(200).json({ success: true, data });
  }
);

teacherPortalRouter.get(
  '/lectures',
  validateRequest({ query: listLecturesQuerySchema }),
  async (req, res) => {
    const auth = getTeacherAuth(req);
    const query = getValidatedQuery<z.infer<typeof listLecturesQuerySchema>>(req);
    const data = await listTeacherLectures(auth, query);
    res.status(200).json({ success: true, data });
  }
);

teacherPortalRouter.post(
  '/lectures',
  validateRequest({ body: createLectureSchema }),
  async (req, res) => {
    const auth = getTeacherAuth(req);
    const body = getValidatedBody<z.infer<typeof createLectureSchema>>(req);
    const data = await createTeacherLectureLog(auth, body);
    res.status(201).json({ success: true, data });
  }
);

teacherPortalRouter.patch(
  '/lectures/:lectureId',
  validateRequest({ params: lectureParamsSchema, body: updateLectureSchema }),
  async (req, res) => {
    const auth = getTeacherAuth(req);
    const params = getValidatedParams<z.infer<typeof lectureParamsSchema>>(req);
    const body = getValidatedBody<z.infer<typeof updateLectureSchema>>(req);
    const data = await updateTeacherLectureLog(auth, params.lectureId, body);
    res.status(200).json({ success: true, data });
  }
);

teacherPortalRouter.get(
  '/progress',
  validateRequest({ query: progressQuerySchema }),
  async (req, res) => {
    const auth = getTeacherAuth(req);
    const query = getValidatedQuery<z.infer<typeof progressQuerySchema>>(req);
    const data = await getTeacherBatchSubjectProgress(auth, query);
    res.status(200).json({ success: true, data });
  }
);

teacherPortalRouter.get(
  '/students/:studentId/progress',
  validateRequest({ params: studentParamsSchema, query: studentProgressQuerySchema }),
  async (req, res) => {
    const auth = getTeacherAuth(req);
    const params = getValidatedParams<z.infer<typeof studentParamsSchema>>(req);
    const query = getValidatedQuery<z.infer<typeof studentProgressQuerySchema>>(req);
    const data = await getTeacherStudentProgressDetail(auth, {
      studentId: params.studentId,
      subjectId: query.subjectId
    });
    res.status(200).json({ success: true, data });
  }
);

teacherPortalRouter.post(
  '/students/:studentId/feedback',
  validateRequest({ params: studentParamsSchema, body: feedbackBodySchema }),
  async (req, res) => {
    const auth = getTeacherAuth(req);
    const params = getValidatedParams<z.infer<typeof studentParamsSchema>>(req);
    const body = getValidatedBody<z.infer<typeof feedbackBodySchema>>(req);
    const data = await createTeacherStudentFeedback(auth, params.studentId, body);
    res.status(201).json({ success: true, data });
  }
);

teacherPortalRouter.get(
  '/assessments',
  validateRequest({ query: listAssessmentsQuerySchema }),
  async (req, res) => {
    const auth = getTeacherAuth(req);
    const query = getValidatedQuery<z.infer<typeof listAssessmentsQuerySchema>>(req);
    const data = await listTeacherAssessments(auth, query);
    res.status(200).json({ success: true, data });
  }
);

teacherPortalRouter.post(
  '/assessments',
  validateRequest({ body: createAssessmentSchema }),
  async (req, res) => {
    const auth = getTeacherAuth(req);
    const body = getValidatedBody<z.infer<typeof createAssessmentSchema>>(req);
    const data = await createTeacherAssessment(auth, body);
    res.status(201).json({ success: true, data });
  }
);

teacherPortalRouter.get(
  '/assessments/:assessmentId',
  validateRequest({ params: assessmentParamsSchema }),
  async (req, res) => {
    const auth = getTeacherAuth(req);
    const params = getValidatedParams<z.infer<typeof assessmentParamsSchema>>(req);
    const data = await getTeacherAssessmentDetail(auth, params.assessmentId);
    res.status(200).json({ success: true, data });
  }
);

teacherPortalRouter.put(
  '/assessments/:assessmentId/marks',
  validateRequest({ params: assessmentParamsSchema, body: saveMarksSchema }),
  async (req, res) => {
    const auth = getTeacherAuth(req);
    const params = getValidatedParams<z.infer<typeof assessmentParamsSchema>>(req);
    const body = getValidatedBody<z.infer<typeof saveMarksSchema>>(req);
    const data = await saveTeacherAssessmentMarks(auth, params.assessmentId, body);
    res.status(200).json({ success: true, data });
  }
);

teacherPortalRouter.get(
  '/materials',
  validateRequest({ query: listMaterialsQuerySchema }),
  async (req, res) => {
    const auth = getTeacherAuth(req);
    const query = getValidatedQuery<z.infer<typeof listMaterialsQuerySchema>>(req);
    const data = await listTeacherMaterials(auth, query);
    res.status(200).json({ success: true, data });
  }
);

teacherPortalRouter.post(
  '/materials',
  handleMaterialUploadMiddleware,
  validateRequest({ body: uploadMaterialBodySchema }),
  async (req, res) => {
    const auth = getTeacherAuth(req);
    const body = getValidatedBody<z.infer<typeof uploadMaterialBodySchema>>(req);
    const data = await uploadTeacherMaterial(auth, {
      ...body,
      file: req.file
        ? {
            buffer: req.file.buffer,
            originalname: req.file.originalname,
            mimetype: req.file.mimetype,
            size: req.file.size
          }
        : undefined
    });
    res.status(201).json({ success: true, data });
  }
);

teacherPortalRouter.get(
  '/materials/:materialId/download',
  validateRequest({ params: materialParamsSchema }),
  async (req, res) => {
    const auth = getTeacherAuth(req);
    const params = getValidatedParams<z.infer<typeof materialParamsSchema>>(req);
    const file = await downloadTeacherMaterial(auth, params.materialId);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Length', String(file.sizeBytes));
    res.setHeader('Content-Disposition', `inline; filename="${file.fileName}"`);
    file.stream.pipe(res);
  }
);

teacherPortalRouter.delete(
  '/materials/:materialId',
  validateRequest({ params: materialParamsSchema }),
  async (req, res) => {
    const auth = getTeacherAuth(req);
    const params = getValidatedParams<z.infer<typeof materialParamsSchema>>(req);
    const data = await archiveTeacherMaterial(auth, params.materialId);
    res.status(200).json({ success: true, data });
  }
);

// --- Teacher Scoped Student Bulk Import (CSV / XLSX) ---

teacherPortalRouter.get(
  '/students/import/template',
  validateRequest({ query: teacherImportTemplateQuerySchema }),
  async (req, res) => {
    const query = getValidatedQuery<z.infer<typeof teacherImportTemplateQuerySchema>>(req);
    const template = await generateImportTemplate(query.format, 'STUDENT');
    res.setHeader('Content-Type', template.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${template.fileName}"`);
    res.status(200).send(template.data);
  }
);

teacherPortalRouter.post(
  '/students/import/preview',
  importUpload.single('file'),
  async (req, res) => {
    const auth = getTeacherAuth(req);
    if (!req.file) {
      throw new AppError(400, 'FILE_REQUIRED', 'Spreadsheet file (.csv or .xlsx) is required');
    }

    const parsedBody = teacherImportPreviewBodySchema.parse(req.body);
    const assignment = auth.assignments.find(
      (a) => a.classBatchId === parsedBody.classBatchId
    );
    if (!assignment) {
      throw new AppError(
        403,
        'TEACHER_ASSIGNMENT_DENIED',
        'You are not assigned to import students into this class/batch'
      );
    }

    let parsedMapping: Record<string, string> | undefined;
    if (parsedBody.columnMapping) {
      try {
        const rawJson: unknown = JSON.parse(parsedBody.columnMapping);
        parsedMapping = z.record(z.string(), z.string()).parse(rawJson);
      } catch {
        throw new AppError(400, 'INVALID_COLUMN_MAPPING', 'columnMapping must be valid JSON object');
      }
    }

    const preview = await createImportPreview({
      instituteId: auth.instituteId,
      actorUserId: auth.userId,
      actorRole: 'TEACHER',
      importType: 'STUDENT',
      branchId: assignment.branchId,
      defaultClassBatchId: assignment.classBatchId,
      mode: parsedBody.mode,
      importBehavior: parsedBody.importBehavior,
      columnMapping: parsedMapping,
      file: req.file
    });

    res.status(201).json({ success: true, data: preview });
  }
);

teacherPortalRouter.patch(
  '/students/import/:jobId/mapping',
  validateRequest({ params: teacherImportJobParamsSchema, body: teacherImportMappingBodySchema }),
  async (req, res) => {
    const auth = getTeacherAuth(req);
    const params = getValidatedParams<z.infer<typeof teacherImportJobParamsSchema>>(req);
    const body = getValidatedBody<z.infer<typeof teacherImportMappingBodySchema>>(req);
    const updated = await updateImportMapping({
      instituteId: auth.instituteId,
      actorUserId: auth.userId,
      actorRole: 'TEACHER',
      jobId: params.jobId,
      columnMapping: body.columnMapping,
      importBehavior: body.importBehavior
    });
    res.status(200).json({ success: true, data: updated });
  }
);

teacherPortalRouter.post(
  '/students/import/confirm',
  validateRequest({ body: teacherImportConfirmBodySchema }),
  async (req, res) => {
    const auth = getTeacherAuth(req);
    const body = getValidatedBody<z.infer<typeof teacherImportConfirmBodySchema>>(req);
    const idempotencyKey = req.header('Idempotency-Key') ?? req.header('idempotency-key');
    const result = await confirmImportJob({
      instituteId: auth.instituteId,
      actorUserId: auth.userId,
      actorRole: 'TEACHER',
      jobId: body.jobId,
      idempotencyKey
    });
    res.status(result.statusCode).json(result.body);
  }
);

teacherPortalRouter.get(
  '/students/import/:jobId',
  validateRequest({ params: teacherImportJobParamsSchema }),
  async (req, res) => {
    const auth = getTeacherAuth(req);
    const params = getValidatedParams<z.infer<typeof teacherImportJobParamsSchema>>(req);
    const job = await getImportJob(auth.instituteId, params.jobId, {
      actorRole: 'TEACHER',
      actorUserId: auth.userId
    });
    res.status(200).json({ success: true, data: job });
  }
);

teacherPortalRouter.get(
  '/students/import/:jobId/errors.csv',
  validateRequest({ params: teacherImportJobParamsSchema }),
  async (req, res) => {
    const auth = getTeacherAuth(req);
    const params = getValidatedParams<z.infer<typeof teacherImportJobParamsSchema>>(req);
    const csv = await buildImportErrorCsv(auth.instituteId, params.jobId, {
      actorRole: 'TEACHER',
      actorUserId: auth.userId
    });
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="import-errors-${params.jobId}.csv"`
    );
    res.status(200).send(csv);
  }
);
